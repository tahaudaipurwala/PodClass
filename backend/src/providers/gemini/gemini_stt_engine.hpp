// gemini_stt_engine.hpp - cloud speech-to-text: Gemini listens to the recording and returns the words.
// Used when no local Whisper model is installed (or for a language Whisper was not set up for). The recording is
// SENT TO GOOGLE with the lesson key and not stored here; PODCLASS_CLOUD_VOICE=off turns it off with the cloud voices.
// The transcript is always shown and editable before use (see stt_engine.hpp), so a mishearing is visible.
#pragma once

#include <chrono>
#include <memory>
#include <nlohmann/json.hpp>
#include <string>
#include <vector>

#include "providers/http_client.hpp"
#include "providers/stt_engine.hpp"

namespace podclass::providers::gemini {

struct GeminiSttConfig {
    std::string api_key;
    std::vector<std::string> models{"gemini-3.8-flash"};  // tried in order (main + fallbacks)
    std::string base_url = "https://generativelanguage.googleapis.com/v1beta";
    std::chrono::milliseconds timeout{60'000};
    std::vector<std::chrono::milliseconds> retry_waits{std::chrono::milliseconds(3'000), std::chrono::milliseconds(8'000)};
};

[[nodiscard]] nlohmann::json build_stt_body(std::string_view wav_base64, std::string_view language_name);
// Text of the first candidate, trimmed; error when Google blocked the answer or sent none.
[[nodiscard]] Result<std::string> parse_stt_response(std::string_view body);

class GeminiSttEngine final : public ISTTEngine {
public:
    GeminiSttEngine(GeminiSttConfig config, std::shared_ptr<IHttpClient> http);
    [[nodiscard]] std::string_view name() const noexcept override { return "gemini-stt (cloud)"; }
    [[nodiscard]] bool can_hear(std::string_view language) const noexcept override;
    Result<SttResult> transcribe(const SttRequest& request, std::stop_token token) override;

private:
    GeminiSttConfig config_;
    std::shared_ptr<IHttpClient> http_;
};

// Local engine first for the languages it hears; the cloud engine for the rest.
class RoutedSttEngine final : public ISTTEngine {
public:
    explicit RoutedSttEngine(std::vector<std::shared_ptr<ISTTEngine>> engines) : engines_(std::move(engines)) {}
    [[nodiscard]] std::string_view name() const noexcept override { return "routed (local + cloud listening)"; }
    [[nodiscard]] bool can_hear(std::string_view language) const noexcept override {
        for (const auto& e : engines_) {
            if (e->can_hear(language)) return true;
        }
        return false;
    }
    Result<SttResult> transcribe(const SttRequest& request, std::stop_token token) override {
        for (const auto& e : engines_) {
            if (request.language.empty() || e->can_hear(request.language)) return e->transcribe(request, token);
        }
        return Error{ErrorCode::InvalidArgument, "no speech-to-text engine hears '" + request.language + "'"};
    }

private:
    std::vector<std::shared_ptr<ISTTEngine>> engines_;
};

}  // namespace podclass::providers::gemini
