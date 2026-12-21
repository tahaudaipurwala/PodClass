#include "providers/clone/clone_tts_engine.hpp"

#include <algorithm>
#include <nlohmann/json.hpp>

#include "audio/wav_reader.hpp"
#include "domain/voice.hpp"
#include "util/base64.hpp"
#include "util/call_log.hpp"

namespace podclass::providers::clone {

using nlohmann::json;

CloneTtsEngine::CloneTtsEngine(CloneConfig config, std::shared_ptr<IHttpClient> http,
                               std::function<std::optional<services::OwnVoiceReference>(const std::string&)> reference)
    : config_(std::move(config)), http_(std::move(http)), reference_(std::move(reference)) {}

void CloneTtsEngine::refresh() const {
    const std::lock_guard lock(mutex_);
    const auto now = std::chrono::steady_clock::now();
    if (checked_ != std::chrono::steady_clock::time_point{} && now - checked_ < std::chrono::seconds(10)) return;
    checked_ = now;
    ready_ = false;
    languages_.clear();
    if (config_.base_url.empty()) return;
    HttpRequest request;
    request.method = "GET";
    request.url = config_.base_url + "/health";
    request.timeout = std::chrono::seconds(2);
    const auto response = http_->send(request, std::stop_token{});
    if (!response || response->status != 200) return;
    const auto body = json::parse(response->body, nullptr, false);
    if (!body.is_object() || body.value("ok", false) != true) return;
    ready_ = true;
    if (body.contains("languages") && body["languages"].is_array()) {
        for (const auto& l : body["languages"]) {
            if (l.is_string()) languages_.push_back(l.get<std::string>());
        }
    }
}

bool CloneTtsEngine::ready() {
    refresh();
    const std::lock_guard lock(mutex_);
    return ready_;
}

bool CloneTtsEngine::can_clone(const std::string& language) {
    return can_speak(language);
}

bool CloneTtsEngine::can_speak(std::string_view language) const noexcept {
    try {
        refresh();
        const std::lock_guard lock(mutex_);
        const std::string code(VoiceLibrary::speech_language(language));
        return ready_ && std::find(languages_.begin(), languages_.end(), code) != languages_.end();
    } catch (...) {
        return false;
    }
}

Result<audio::AudioClip> CloneTtsEngine::synthesize(const TtsRequest& request, std::stop_token token) {
    if (config_.base_url.empty()) {
        return Error{ErrorCode::ProviderUnavailable, "the own-voice add-on is not set up (PODCLASS_CLONE_URL)"};
    }
    const auto ref = reference_(request.voice_id);
    if (!ref) return Error{ErrorCode::NotFound, "this own voice no longer exists"};
    json body{{"text", request.text},
              {"language", request.language},
              {"reference_audio", util::base64_encode(ref->wav)},
              {"reference_text", ref->text}};
    HttpRequest http;
    http.method = "POST";
    http.url = config_.base_url + "/speak";
    http.headers = {{"Content-Type", "application/json"}};
    http.body = body.dump();
    http.timeout = config_.timeout;
    util::CallTimer timer("voice", "own voice");
    auto response = http_->send(http, token);
    timer.outcome(!response ? "failed: " + response.error().message.substr(0, 80)
                            : (response->status == 200 ? "ok" : "HTTP " + std::to_string(response->status)));
    if (!response) {
        if (response.error().code == ErrorCode::Cancelled) return response.error();
        return Error{ErrorCode::ProviderUnavailable, "the own-voice add-on did not answer (is it running?): " + response.error().message};
    }
    if (response->status != 200) {
        const auto err = json::parse(response->body, nullptr, false);
        const std::string detail = err.is_object() && err.contains("error") && err["error"].is_string() ? err["error"].get<std::string>() : "";
        return Error{ErrorCode::ProviderUnavailable, "the own-voice add-on refused the request (HTTP " + std::to_string(response->status) + ") " + detail};
    }
    auto clip = audio::decode_wav_any(response->body);
    if (!clip) return Error{ErrorCode::ParseError, "the own-voice add-on returned audio that could not be read: " + clip.error().message};
    return clip;
}

}  // namespace podclass::providers::clone
