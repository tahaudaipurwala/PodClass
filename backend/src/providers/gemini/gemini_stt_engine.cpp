#include "providers/gemini/gemini_stt_engine.hpp"
#include "util/call_log.hpp"

#include <thread>

#include "audio/wav_writer.hpp"
#include "domain/languages.hpp"
#include "util/base64.hpp"

namespace podclass::providers::gemini {

using nlohmann::json;

json build_stt_body(std::string_view wav_base64, std::string_view language_name) {
    std::string prompt =
        "Transcribe this recording exactly as spoken, in the language that is spoken. Write only the words, no "
        "labels, no translation, no notes. If nothing intelligible is said, reply with an empty text.";
    if (!language_name.empty()) prompt += " The speaker is expected to speak " + std::string(language_name) + ".";
    return json{{"contents", json::array({json{{"parts", json::array({json{{"text", prompt}},
                                                                     json{{"inline_data",
                                                                           {{"mime_type", "audio/wav"},
                                                                            {"data", wav_base64}}}}})}}})},
                {"generationConfig", {{"temperature", 0.0}}}};
}

Result<std::string> parse_stt_response(std::string_view body) {
    const auto doc = json::parse(body, nullptr, false);
    if (doc.is_discarded() || !doc.is_object()) return Error{ErrorCode::ParseError, "Gemini sent an unreadable answer"};
    const auto cand = doc.find("candidates");
    if (cand == doc.end() || !cand->is_array() || cand->empty()) {
        return Error{ErrorCode::ProviderUnavailable, "Gemini returned no transcript (the recording may have been blocked)"};
    }
    std::string text;
    const auto& content = (*cand)[0].value("content", json::object());
    for (const auto& part : content.value("parts", json::array())) {
        if (part.is_object() && part.contains("text") && part["text"].is_string()) text += part["text"].get<std::string>();
    }
    const auto b = text.find_first_not_of(" \t\r\n");
    if (b == std::string::npos) return std::string{};
    const auto e = text.find_last_not_of(" \t\r\n");
    return text.substr(b, e - b + 1);
}

GeminiSttEngine::GeminiSttEngine(GeminiSttConfig config, std::shared_ptr<IHttpClient> http)
    : config_(std::move(config)), http_(std::move(http)) {}

bool GeminiSttEngine::can_hear(std::string_view language) const noexcept {
    return language.empty() || Languages::find(language) != nullptr;
}

Result<SttResult> GeminiSttEngine::transcribe(const SttRequest& request, std::stop_token token) {
    if (config_.api_key.empty()) return Error{ErrorCode::ProviderUnavailable, "GEMINI_API_KEY is not set"};
    auto wav = audio::encode_wav_pcm16(request.audio);
    if (!wav) return wav.error();
    const std::string b64 = util::base64_encode(std::string_view(reinterpret_cast<const char*>(wav->data()), wav->size()));
    const auto* lang = request.language.empty() ? nullptr : Languages::find(request.language);

    HttpRequest http;
    http.method = "POST";
    http.headers = {{"Content-Type", "application/json"}, {"x-goog-api-key", config_.api_key}};
    http.body = build_stt_body(b64, lang != nullptr ? std::string(lang->english_name) : std::string()).dump();
    http.timeout = config_.timeout;

    Error last{ErrorCode::ProviderUnavailable, "Gemini was not called"};
    for (const auto& model : config_.models) {
        http.url = config_.base_url + "/models/" + model + ":generateContent";
        for (std::size_t attempt = 0;; ++attempt) {
            util::CallTimer timer("listening", model);
            auto response = http_->send(http, token);
            timer.outcome(!response ? "failed" : (response->status >= 200 && response->status < 300 ? "ok" : "HTTP " + std::to_string(response->status)));
            if (token.stop_requested()) return Error{ErrorCode::Cancelled, "cancelled while Gemini was listening"};
            if (!response) {
                last = std::move(response).error();
                break;
            }
            const int status = response->status;
            if (status == 200) {
                auto text = parse_stt_response(response->body);
                if (!text) return text.error();
                return SttResult{*text, request.language};
            }
            if (status == 401 || status == 403) {
                return Error{ErrorCode::ProviderUnavailable,
                             "Google did not accept the Gemini key for listening (HTTP " + std::to_string(status) +
                                 "); run scripts/check-gemini.ps1"};
            }
            last = Error{status == 429 ? ErrorCode::RateLimited : ErrorCode::ProviderUnavailable,
                         "Gemini could not transcribe the recording (HTTP " + std::to_string(status) + ")"};
            const bool busy = status == 429 || status == 500 || status == 502 || status == 503;
            if (busy && attempt < config_.retry_waits.size()) {
                std::this_thread::sleep_for(config_.retry_waits[attempt]);
                continue;
            }
            break;
        }
    }
    return last;
}

}  // namespace podclass::providers::gemini
