// gemini_provider.hpp - ILLMProvider for the Google Gemini API (free tier
// default, ADR 0001). REST: POST {base_url}/models/{model}:generateContent with
// the key in the x-goog-api-key header.
#pragma once

#include <memory>
#include <nlohmann/json.hpp>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

#include "providers/http_client.hpp"
#include "providers/llm_provider.hpp"

namespace podclass::providers::gemini {

struct GeminiConfig {
    std::string api_key;  // from the GEMINI_API_KEY environment variable; never logged
    // Free-tier model per Google's pricing page (checked 2026-12-05). Model IDs
    // change often, so this is configurable (PODCLASS_GEMINI_MODEL).
    std::string model = "gemini-3.5-flash";
    std::string base_url = "https://generativelanguage.googleapis.com/v1beta";
    // A full lesson (structured JSON from a thinking model) can take more than a minute.
    std::chrono::milliseconds timeout{75'000};
    std::chrono::seconds total_budget{200};  // all models and retries together
    // Ask for little "thinking": a lesson is writing, not a puzzle, and Gemini 3 models think a long time by default.
    // If a model rejects the setting it is dropped automatically (and remembered).
    bool low_thinking = true;
    // Tried in order when the main model is overloaded (HTTP 503/429/5xx) or too slow. A model that does
    // not exist for this key (404) is skipped, so a wrong name here costs nothing.
    std::vector<std::string> fallback_models;
    // Wait before the 2nd and 3rd try of the SAME model on 503/429/500 (overload is usually brief).
    std::vector<std::chrono::milliseconds> retry_waits{std::chrono::milliseconds(4'000), std::chrono::milliseconds(10'000)};
    // How many calls may be in flight at once. Several long structured calls started together (a lesson, a podcast
    // script and a chat answer in three tabs) can all stall on a free-tier key, so they take turns: "long" calls
    // (a response schema: lessons, podcast scripts) and "quick" calls (Agent, tutor, checks) have separate lanes,
    // so a quick answer never waits behind a long one. 0 = no limit.
    std::chrono::milliseconds quick_timeout{25'000};  // per try for chat-style answers
    int max_long_calls = 2;
    int max_quick_calls = 3;
    std::chrono::seconds max_queue_wait{420};  // longest a call waits for its turn
};

// --- Pure functions: no network, unit-tested directly ------------------------

// The JSON body sent to generateContent.
[[nodiscard]] nlohmann::json build_request_body(const LlmRequest& request);

// Turns any HTTP status + body from generateContent into a Result.
[[nodiscard]] Result<LlmResponse> parse_response(int http_status, std::string_view body,
                                                 std::string_view requested_model);

// --- The provider ----------------------------------------------------------------

class GeminiProvider final : public ILLMProvider {
public:
    GeminiProvider(GeminiConfig config, std::shared_ptr<IHttpClient> http);

    [[nodiscard]] std::string_view name() const noexcept override { return "gemini"; }
    [[nodiscard]] bool supports_images() const noexcept override { return true; }
    Result<LlmResponse> complete(const LlmRequest& request, std::stop_token token) override;

private:
    GeminiConfig config_;
    std::atomic<int> thinking_step_{0};   // 0 minimal, 1 low, 2 none (each step taken when a model rejects the one before)
    std::atomic<bool> schema_slow_{false};
    // Turn-taking for calls (see GeminiConfig::max_long_calls). Waiting here is not counted against Google's time.
    bool acquire(bool long_lane, std::stop_token token);
    void release(bool long_lane);
    std::mutex gate_mutex_;
    std::condition_variable_any gate_cv_;
    int running_[2]{0, 0};  // [quick, long]
    int waiting_[2]{0, 0};
    std::shared_ptr<IHttpClient> http_;  // shared: one HTTPS client serves all providers
};

}  // namespace podclass::providers::gemini
