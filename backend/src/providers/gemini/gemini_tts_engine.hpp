// gemini_tts_engine.hpp - cloud voices: Google's Gemini speech model reads text aloud in 100+ languages.
//
// Used only for languages that have no local voice (Japanese, Chinese, Korean, Arabic, ...). The text of the
// lesson segment is SENT TO GOOGLE with the same key as the lesson model; PODCLASS_CLOUD_VOICE=off disables it.
//
// Google's docs (checked 16-18 Dec 2026) describe a new "interactions" endpoint and the model
// gemini-3.8-flash-tts; the older generateContent form with gemini-3.1-flash-tts-preview is kept as an automatic
// fallback because the docs page itself shows only one shape. NEITHER HAS BEEN RUN AGAINST A REAL KEY BY THE AUTHOR:
// the parsing is unit-tested against both documented response shapes, and scripts/check-gemini.ps1 tests the live call.
#pragma once

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <mutex>
#include <map>
#include <memory>
#include <nlohmann/json.hpp>
#include <string>
#include <string_view>

#include "providers/http_client.hpp"
#include "providers/tts_engine.hpp"

namespace podclass::providers::gemini {

inline constexpr std::string_view kGeminiTtsEngine = "gemini-tts";

struct GeminiTtsConfig {
    std::string api_key;  // GEMINI_API_KEY; never logged
    std::string model = "gemini-3.8-flash-tts";
    std::string fallback_model = "gemini-3.1-flash-tts-preview";
    // Each model has its OWN free daily allowance (the main one is only 10 requests a day), so when one is used up
    // the next is tried. Every name here is checked at run time: a model this key cannot use is skipped.
    std::vector<std::string> extra_models{"gemini-2.5-flash-preview-tts"};
    std::string base_url = "https://generativelanguage.googleapis.com/v1beta";
    std::chrono::milliseconds timeout{60'000};
    int max_attempts = 4;                       // on 429 (rate limit) only
    std::chrono::seconds retry_wait{6};         // base pause after a 429; grows with each attempt, capped at 30 s
    int max_concurrent = 4;                     // requests in flight at once; drops to 1 after a 429, then recovers
};

// The 30 prebuilt voice names from Google's docs; Voice::speaker_id indexes this list.
[[nodiscard]] std::string_view gemini_voice_name(int index) noexcept;

// --- Pure functions (no network; unit-tested) ---------------------------------------------------
[[nodiscard]] nlohmann::json build_interactions_body(std::string_view model, std::string_view text, std::string_view voice);
[[nodiscard]] nlohmann::json build_generate_content_body(std::string_view text, std::string_view voice);
// Finds the audio in either response shape and decodes WAV or raw 16-bit PCM (default 24 kHz mono).
[[nodiscard]] Result<audio::AudioClip> parse_tts_response(std::string_view body);
[[nodiscard]] Result<audio::AudioClip> decode_pcm_or_wav(std::string_view bytes, int default_rate);
// Splits long text at sentence ends into pieces of at most `max_chars` bytes.
[[nodiscard]] std::vector<std::string> split_for_tts(std::string_view text, std::size_t max_chars = 1800);

class GeminiTtsEngine final : public ITTSEngine {
public:
    GeminiTtsEngine(GeminiTtsConfig config, std::shared_ptr<IHttpClient> http);

    [[nodiscard]] std::string_view name() const noexcept override { return "gemini-tts (cloud)"; }
    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override;
    [[nodiscard]] bool is_fallback() const noexcept override { return true; }
    [[nodiscard]] int parallelism() const noexcept override { return 4; }
    [[nodiscard]] bool has_engine(std::string_view engine) const noexcept override { return engine == kGeminiTtsEngine; }
    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override;

private:
    Result<audio::AudioClip> one_piece(std::string_view text, std::string_view voice, std::stop_token token);

    GeminiTtsConfig config_;
    std::shared_ptr<IHttpClient> http_;
    // Rate-limit gate: at most `limit_` requests at once, and after a 429 everyone waits out a shared cool-down
    // instead of stampeding Google again.
    Result<void> acquire(std::stop_token token);
    void release(bool rate_limited, int attempt);

    std::mutex gate_mutex_;
    std::condition_variable_any gate_cv_;
    int in_flight_ = 0;
    int limit_ = 3;
    std::chrono::steady_clock::time_point cool_until_{};
    std::map<std::string, std::chrono::steady_clock::time_point> exhausted_until_;  // model -> daily quota used up
    std::atomic<bool> use_generate_content_{false};  // flips once if the interactions endpoint does not exist
};

}  // namespace podclass::providers::gemini
