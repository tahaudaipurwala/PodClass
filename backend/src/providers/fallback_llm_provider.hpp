// fallback_llm_provider.hpp - several AI providers behind one, built so that one bad provider never stalls the app.
//
// 1. Order: providers are tried in the order given, but a provider that just failed is put on a short
//    cooldown (rate limit: 90 s, down/timeout: 45 s) and skipped while the others work. If every provider is
//    cooling down they are all still tried, so the app never refuses to try.
// 2. Hedging: if the first provider has not answered after a soft deadline (10 s for short answers, 35 s for
//    lesson-sized ones) the next provider is started in parallel. The first good answer wins and the rest are
//    cancelled. This keeps a slow or quota-exhausted provider from costing the person a whole timeout.
// 3. A failure another provider could fix (RateLimited, ProviderUnavailable, Timeout) starts the next one at once.
//    Cancelled, InvalidArgument, ContentBlocked and ParseError are returned as they are.
#pragma once

#include <chrono>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "providers/llm_provider.hpp"

namespace podclass::providers {

struct FallbackOptions {
    std::chrono::milliseconds hedge_quick{10'000};
    std::chrono::milliseconds hedge_long{35'000};
    std::chrono::milliseconds cooldown_rate_limited{90'000};
    std::chrono::milliseconds cooldown_down{45'000};
};

class FallbackLlmProvider final : public ILLMProvider {
public:
    explicit FallbackLlmProvider(std::vector<std::shared_ptr<ILLMProvider>> chain, FallbackOptions options = {});

    [[nodiscard]] std::string_view name() const noexcept override { return "fallback"; }
    [[nodiscard]] bool supports_images() const noexcept override;
    Result<LlmResponse> complete(const LlmRequest& request, std::stop_token token) override;

    // Name of the provider that answered last (for logs / UI), empty before any success.
    [[nodiscard]] std::string last_used() const;

    // For the Settings page: each provider and when it can be tried again ("ready" or "cooling down 41 s").
    struct Health {
        std::string name;
        bool ready = true;
        int cooldown_seconds = 0;
        std::string last_error;
    };
    [[nodiscard]] std::vector<Health> health() const;

private:
    struct Slot {
        std::shared_ptr<ILLMProvider> provider;
        std::chrono::steady_clock::time_point blocked_until{};
        std::string last_error;
    };
    void note_success(std::size_t index);
    void note_failure(std::size_t index, const Error& error);

    FallbackOptions options_;
    mutable std::mutex mutex_;
    std::vector<Slot> slots_;
    std::string last_used_;
};

}  // namespace podclass::providers
