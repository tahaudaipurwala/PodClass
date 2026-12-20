#include "providers/gemini/gemini_tts_engine.hpp"

#include <cctype>
#include <algorithm>
#include "util/call_log.hpp"

#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <thread>

#include "domain/languages.hpp"
#include "domain/voice.hpp"
#include "util/base64.hpp"

namespace podclass::providers::gemini {
namespace {

using json = nlohmann::json;

constexpr auto kVoiceNames = std::to_array<std::string_view>(
    {"Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede", "Callirrhoe", "Autonoe",
     "Enceladus", "Iapetus", "Umbriel", "Algieba", "Despina", "Erinome", "Algenib", "Rasalgethi", "Laomedeia",
     "Achernar", "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi", "Vindemiatrix",
     "Sadachbia", "Sadaltager", "Sulafat"});

constexpr std::size_t kMaxAudioBytes = 40U * 1024U * 1024U;

std::string clip(std::string_view s, std::size_t n = 220) {
    return std::string(s.substr(0, n)) + (s.size() > n ? "..." : "");
}

// Google error bodies: {"error":{"code":429,"message":"...","status":"RESOURCE_EXHAUSTED"}}
std::string google_error_text(std::string_view body) {
    const auto parsed = json::parse(body, nullptr, false);
    if (parsed.is_object() && parsed.contains("error") && parsed["error"].is_object()) {
        const auto& e = parsed["error"];
        const std::string status = e.value("status", "");
        const std::string message = e.value("message", "");
        return clip(status.empty() ? message : status + ": " + message);
    }
    return "";
}

std::uint32_t le32(const unsigned char* p) {
    return static_cast<std::uint32_t>(p[0]) | (static_cast<std::uint32_t>(p[1]) << 8) |
           (static_cast<std::uint32_t>(p[2]) << 16) | (static_cast<std::uint32_t>(p[3]) << 24);
}
std::uint16_t le16(const unsigned char* p) { return static_cast<std::uint16_t>(p[0] | (p[1] << 8)); }

audio::AudioClip pcm16_to_clip(const unsigned char* data, std::size_t bytes, int channels, int rate) {
    audio::AudioClip out;
    out.sample_rate = rate;
    const std::size_t frames = bytes / (2U * static_cast<std::size_t>(channels));
    out.samples.reserve(frames);
    for (std::size_t i = 0; i < frames; ++i) {
        float sum = 0.0F;
        for (int c = 0; c < channels; ++c) {
            const std::size_t at = (i * static_cast<std::size_t>(channels) + static_cast<std::size_t>(c)) * 2U;
            const auto v = static_cast<std::int16_t>(le16(data + at));
            sum += static_cast<float>(v) / 32768.0F;
        }
        out.samples.push_back(sum / static_cast<float>(channels));
    }
    return out;
}

// Looks for {"type":"audio","data":"<base64>"} anywhere (new interactions shape), and for the older
// candidates[].content.parts[].inlineData{mimeType,data} shape. Fills `mime` when one is given.
bool find_audio(const json& node, std::string& data, std::string& mime) {
    if (node.is_object()) {
        const auto type = node.find("type");
        const auto d = node.find("data");
        if (type != node.end() && type->is_string() && *type == "audio" && d != node.end() && d->is_string()) {
            data = d->get<std::string>();
            const auto m = node.find("mime_type");
            if (m != node.end() && m->is_string()) mime = m->get<std::string>();
            return true;
        }
        for (const char* key : {"inlineData", "inline_data"}) {
            const auto inl = node.find(key);
            if (inl != node.end() && inl->is_object() && inl->contains("data") && (*inl)["data"].is_string()) {
                data = (*inl)["data"].get<std::string>();
                for (const char* mk : {"mimeType", "mime_type"}) {
                    if (inl->contains(mk) && (*inl)[mk].is_string()) mime = (*inl)[mk].get<std::string>();
                }
                return true;
            }
        }
        for (const auto& item : node.items()) {
            if (find_audio(item.value(), data, mime)) return true;
        }
    } else if (node.is_array()) {
        for (const auto& item : node) {
            if (find_audio(item, data, mime)) return true;
        }
    }
    return false;
}

int rate_from_mime(std::string_view mime, int fallback) {
    const auto at = mime.find("rate=");
    if (at == std::string_view::npos) return fallback;
    int rate = 0;
    for (std::size_t i = at + 5; i < mime.size() && mime[i] >= '0' && mime[i] <= '9'; ++i) {
        rate = rate * 10 + (mime[i] - '0');
        if (rate > 192000) return fallback;
    }
    return rate >= 8000 ? rate : fallback;
}

}  // namespace

std::string_view gemini_voice_name(int index) noexcept {
    if (index < 0 || static_cast<std::size_t>(index) >= kVoiceNames.size()) return kVoiceNames[3];  // Kore
    return kVoiceNames[static_cast<std::size_t>(index)];
}

json build_interactions_body(std::string_view model, std::string_view text, std::string_view voice) {
    return json{{"model", model},
                {"input", json::array({json{{"type", "user_input"},
                                            {"content", json::array({json{{"type", "text"}, {"text", text}}})}}})},
                {"response_format", {{"type", "audio"}}},
                {"generation_config", {{"speech_config", json::array({json{{"voice", voice}}})}}}};
}

json build_generate_content_body(std::string_view text, std::string_view voice) {
    return json{{"contents", json::array({json{{"parts", json::array({json{{"text", text}}})}}})},
                {"generationConfig",
                 {{"responseModalities", json::array({"AUDIO"})},
                  {"speechConfig", {{"voiceConfig", {{"prebuiltVoiceConfig", {{"voiceName", voice}}}}}}}}}};
}

Result<audio::AudioClip> decode_pcm_or_wav(std::string_view bytes, int default_rate) {
    const auto* p = reinterpret_cast<const unsigned char*>(bytes.data());
    if (bytes.size() >= 44 && std::memcmp(p, "RIFF", 4) == 0 && std::memcmp(p + 8, "WAVE", 4) == 0) {
        int channels = 1;
        int rate = default_rate;
        int bits = 16;
        std::size_t pos = 12;
        while (pos + 8 <= bytes.size()) {
            const std::uint32_t size = le32(p + pos + 4);
            const std::size_t body = pos + 8;
            if (std::memcmp(p + pos, "fmt ", 4) == 0 && body + 16 <= bytes.size()) {
                channels = le16(p + body + 2);
                rate = static_cast<int>(le32(p + body + 4));
                bits = le16(p + body + 14);
            } else if (std::memcmp(p + pos, "data", 4) == 0) {
                const std::size_t avail = bytes.size() - body;
                const std::size_t len = size > avail ? avail : size;  // streamed WAVs may claim 0 or too much
                if (bits != 16 || channels < 1 || channels > 2 || rate < 8000) {
                    return Error{ErrorCode::ParseError, "the cloud voice returned audio in an unexpected format"};
                }
                return pcm16_to_clip(p + body, len == 0 ? avail : len, channels, rate);
            }
            pos = body + size + (size % 2U);
        }
        return Error{ErrorCode::ParseError, "the cloud voice returned a WAV file with no audio in it"};
    }
    if (bytes.size() < 2) return Error{ErrorCode::ParseError, "the cloud voice returned no audio"};
    return pcm16_to_clip(p, bytes.size(), 1, default_rate);
}

Result<audio::AudioClip> parse_tts_response(std::string_view body) {
    const auto parsed = json::parse(body, nullptr, false);
    if (parsed.is_discarded()) return Error{ErrorCode::ParseError, "the cloud voice answered with something that is not JSON"};
    std::string data;
    std::string mime;
    if (!find_audio(parsed, data, mime)) {
        return Error{ErrorCode::ParseError, "the cloud voice answer had no audio in it: " + clip(body, 160)};
    }
    std::string bytes;
    if (!util::base64_decode(data, bytes) || bytes.empty() || bytes.size() > kMaxAudioBytes) {
        return Error{ErrorCode::ParseError, "the cloud voice audio could not be decoded"};
    }
    return decode_pcm_or_wav(bytes, rate_from_mime(mime, 24000));
}

std::vector<std::string> split_for_tts(std::string_view text, std::size_t max_chars) {
    std::vector<std::string> pieces;
    std::string current;
    std::size_t i = 0;
    while (i < text.size()) {
        // one sentence: up to and including . ! ? ； 。 ！ ？ ۔ । (as bytes) followed by space/end
        std::size_t end = i;
        while (end < text.size()) {
            const char c = text[end];
            ++end;
            if (c == '.' || c == '!' || c == '?' || c == '\n') {
                if (end >= text.size() || text[end] == ' ' || text[end] == '\n') break;
            }
            // multi-byte sentence enders: 。(E3 80 82) ！(EF BC 81) ？(EF BC 9F) ।(E0 A5 A4) ۔(DB 94) ؟(D8 9F)
            if (end >= 3) {
                const auto* t = reinterpret_cast<const unsigned char*>(text.data() + end - 3);
                if ((t[0] == 0xE3 && t[1] == 0x80 && t[2] == 0x82) || (t[0] == 0xEF && t[1] == 0xBC && (t[2] == 0x81 || t[2] == 0x9F)) ||
                    (t[0] == 0xE0 && t[1] == 0xA5 && t[2] == 0xA4)) {
                    break;
                }
            }
            if (end - i >= max_chars) break;
        }
        const std::string_view sentence = text.substr(i, end - i);
        if (!current.empty() && current.size() + sentence.size() > max_chars) {
            pieces.push_back(std::move(current));
            current.clear();
        }
        current += sentence;
        i = end;
    }
    if (current.find_first_not_of(" \n\t") != std::string::npos) pieces.push_back(std::move(current));
    return pieces;
}

GeminiTtsEngine::GeminiTtsEngine(GeminiTtsConfig config, std::shared_ptr<IHttpClient> http)
    : config_(std::move(config)), http_(std::move(http)) {
    config_.max_concurrent = std::max(1, config_.max_concurrent);
    limit_ = config_.max_concurrent;
}

Result<void> GeminiTtsEngine::acquire(std::stop_token token) {
    std::unique_lock lock(gate_mutex_);
    for (;;) {
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        const auto now = std::chrono::steady_clock::now();
        if (in_flight_ < limit_ && now >= cool_until_) {
            ++in_flight_;
            return ok();
        }
        const auto until = now < cool_until_ ? cool_until_ : now + std::chrono::milliseconds(200);
        gate_cv_.wait_until(lock, token, until, [] { return false; });
    }
}

void GeminiTtsEngine::release(bool rate_limited, int attempt) {
    {
        const std::lock_guard lock(gate_mutex_);
        --in_flight_;
        if (rate_limited) {
            limit_ = 1;  // be gentle until a request succeeds again
            const auto wait = std::min<std::chrono::seconds>(config_.retry_wait * attempt, std::chrono::seconds(30));
            cool_until_ = std::max(cool_until_, std::chrono::steady_clock::now() + wait);
        } else if (limit_ < config_.max_concurrent) {
            ++limit_;
        }
    }
    gate_cv_.notify_all();
}

bool GeminiTtsEngine::can_speak(std::string_view language) const noexcept {
    // Gemini speaks 130+ languages; every language PodClass writes lessons in is covered.
    return Languages::find(VoiceLibrary::speech_language(language)) != nullptr;
}

Result<audio::AudioClip> GeminiTtsEngine::one_piece(std::string_view text, std::string_view voice, std::stop_token token) {
    std::vector<std::string> models{config_.model};
    if (!config_.fallback_model.empty()) models.push_back(config_.fallback_model);
    for (const auto& m : config_.extra_models) {
        if (!m.empty() && std::find(models.begin(), models.end(), m) == models.end()) models.push_back(m);
    }
    Error daily_error{ErrorCode::RateLimited, "the cloud voice quota is used up"};
    for (int attempt = 1;; ++attempt) {
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        // The first model whose daily allowance is not used up.
        std::size_t mi = models.size();
        {
            const std::lock_guard lock(gate_mutex_);
            const auto now = std::chrono::steady_clock::now();
            for (std::size_t i = 0; i < models.size(); ++i) {
                const auto it = exhausted_until_.find(models[i]);
                if (it == exhausted_until_.end() || it->second <= now) { mi = i; break; }
            }
        }
        if (mi == models.size()) return daily_error;
        const std::string& model = models[mi];
        const bool legacy = mi > 0 || use_generate_content_.load();
        HttpRequest request;
        request.method = "POST";
        request.headers = {{"Content-Type", "application/json"}, {"x-goog-api-key", config_.api_key}, {"Api-Revision", "2026-05-20"}};
        if (legacy) {
            request.url = config_.base_url + "/models/" + (mi == 0 && !config_.fallback_model.empty() ? config_.fallback_model : model) + ":generateContent";
            request.body = build_generate_content_body(text, voice).dump();
        } else {
            request.url = config_.base_url + "/interactions";
            request.body = build_interactions_body(model, text, voice).dump();
        }
        request.timeout = config_.timeout;
        if (auto gate = acquire(token); !gate) return gate.error();
        util::CallTimer timer("voice", model);
        auto response = http_->send(request, token);
        timer.outcome(!response ? "failed: " + response.error().message.substr(0, 80)
                                : (response->status >= 200 && response->status < 300 ? "ok" : "HTTP " + std::to_string(response->status)));
        const bool limited = response && response->status == 429;
        // A per-day quota will not clear in a minute (and retrying would waste requests): note it and use the next model.
        std::string lower;
        if (limited) {
            lower = response->body;
            std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        }
        const bool daily = limited && (lower.find("perday") != std::string::npos || lower.find("per day") != std::string::npos ||
                                       lower.find("limit: 0") != std::string::npos);
        release(limited && !daily, attempt);
        if (!response) return std::move(response).error();
        const int status = response->status;
        if (status >= 200 && status < 300) return parse_tts_response(response->body);

        const std::string detail = google_error_text(response->body);
        const std::string suffix = detail.empty() ? "" : " (" + detail + ")";
        // The interactions endpoint is not there for this key/version: use the older generateContent form once.
        if (!legacy && (status == 404 || status == 405)) {
            use_generate_content_.store(true);
            continue;
        }
        if (daily) {
            int named = 0;  // "limit: 10 requests per day"
            if (const auto at = lower.find("limit: "); at != std::string::npos) named = std::atoi(lower.c_str() + at + 7);
            util::CallLog::instance().note_daily_limit("voice", model, named);
            {
                const std::lock_guard lock(gate_mutex_);
                exhausted_until_[model] = std::chrono::steady_clock::now() + std::chrono::hours(1);  // re-checked hourly
            }
            daily_error = Error{ErrorCode::RateLimited,
                                "Google's free daily limit for cloud voices is used up (about 10 voice requests per model per day on a "
                                "free key). Use a local voice, enable billing, or try again tomorrow" + suffix};
            continue;
        }
        if (mi > 0 && (status == 404 || status == 400)) {  // this extra model is not usable with this key: skip it
            const std::lock_guard lock(gate_mutex_);
            exhausted_until_[model] = std::chrono::steady_clock::now() + std::chrono::hours(6);
            daily_error = Error{ErrorCode::ProviderUnavailable, "the cloud voice refused the request" + suffix};
            continue;
        }
        if (status == 429 && attempt < config_.max_attempts) continue;  // acquire() waits out the shared cool-down
        switch (status) {
            case 400:
                return Error{ErrorCode::ProviderUnavailable, "the cloud voice refused the request" + suffix};
            case 401:
            case 403:
                return Error{ErrorCode::ProviderUnavailable,
                             "the cloud voice rejected the Gemini key (HTTP " + std::to_string(status) + "); run scripts/check-gemini.ps1" + suffix};
            case 404:
                return Error{ErrorCode::ProviderUnavailable,
                             "cloud voice model not found; check PODCLASS_GEMINI_TTS_MODEL" + suffix};
            case 429:
                return Error{ErrorCode::RateLimited, "the cloud voice is busy (too many requests per minute); try again in a minute" + suffix};
            case 504:
                return Error{ErrorCode::Timeout, "the cloud voice timed out" + suffix};
            default:
                return Error{ErrorCode::ProviderUnavailable, "the cloud voice failed (HTTP " + std::to_string(status) + ")" + suffix};
        }
    }
}

Result<audio::AudioClip> GeminiTtsEngine::synthesize(const TtsRequest& request, std::stop_token token) {
    if (config_.api_key.empty()) return Error{ErrorCode::ProviderUnavailable, "GEMINI_API_KEY is not set"};
    if (request.text.empty()) return Error{ErrorCode::InvalidArgument, "there is no text to speak"};
    if (!can_speak(request.language)) {
        return Error{ErrorCode::InvalidArgument, "no cloud voice is listed for '" + request.language + "'"};
    }
    const std::string voice(gemini_voice_name(request.speaker_id));
    audio::AudioClip joined;
    for (const auto& piece : split_for_tts(request.text)) {
        auto clip_result = one_piece(piece, voice, token);
        if (!clip_result) return clip_result.error();
        auto& part = *clip_result;
        if (joined.sample_rate == 0) joined.sample_rate = part.sample_rate;
        if (part.sample_rate != joined.sample_rate) {
            return Error{ErrorCode::ParseError, "the cloud voice changed its sample rate in the middle of a segment"};
        }
        joined.samples.insert(joined.samples.end(), part.samples.begin(), part.samples.end());
    }
    if (joined.empty()) return Error{ErrorCode::ProviderUnavailable, "the cloud voice produced no audio"};
    return joined;
}

}  // namespace podclass::providers::gemini
