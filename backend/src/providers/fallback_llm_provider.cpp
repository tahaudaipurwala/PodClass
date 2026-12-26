#include "providers/fallback_llm_provider.hpp"

#include <algorithm>
#include <condition_variable>
#include <optional>
#include <thread>
#include <utility>

namespace podclass::providers {
namespace {

using Clock = std::chrono::steady_clock;

// Which failures should hand the request to the next provider. Besides "busy" and "down", this includes a provider
// rejecting this particular request (HTTP 400, e.g. Groq cannot satisfy a strict JSON schema) or answering with
// something unusable (ParseError): another provider may well handle it. A safety block and a cancel stop the chain.
bool worth_trying_next(ErrorCode code) {
    return code == ErrorCode::RateLimited || code == ErrorCode::ProviderUnavailable || code == ErrorCode::Timeout ||
           code == ErrorCode::InvalidArgument || code == ErrorCode::ParseError;
}

// What the attempts share. Lives in a shared_ptr so a late thread never touches freed memory.
struct Race {
    std::mutex m;
    std::condition_variable cv;
    std::optional<std::pair<std::size_t, LlmResponse>> winner;
    std::optional<Error> fatal;  // an error that no other provider can fix
    std::size_t finished = 0;
    std::string trail;
    ErrorCode last_code = ErrorCode::ProviderUnavailable;
    bool failed_since_last_launch = false;
};

}  // namespace

FallbackLlmProvider::FallbackLlmProvider(std::vector<std::shared_ptr<ILLMProvider>> chain, FallbackOptions options)
    : options_(options) {
    for (auto& p : chain) slots_.push_back(Slot{std::move(p), {}, {}});
}

bool FallbackLlmProvider::supports_images() const noexcept {
    for (const auto& slot : slots_) {
        if (slot.provider->supports_images()) return true;
    }
    return false;
}

void FallbackLlmProvider::note_success(std::size_t index) {
    const std::lock_guard lock(mutex_);
    slots_[index].blocked_until = {};
    slots_[index].last_error.clear();
    last_used_ = std::string(slots_[index].provider->name());
}

void FallbackLlmProvider::note_failure(std::size_t index, const Error& error) {
    if (error.code == ErrorCode::Cancelled) return;  // lost the race or the person left: not the provider's fault
    const std::lock_guard lock(mutex_);
    slots_[index].last_error = error.message.substr(0, 200);
    if (error.code == ErrorCode::RateLimited) {
        slots_[index].blocked_until = Clock::now() + options_.cooldown_rate_limited;
    } else if (error.code == ErrorCode::ProviderUnavailable || error.code == ErrorCode::Timeout) {
        slots_[index].blocked_until = Clock::now() + options_.cooldown_down;
    }
}

std::vector<FallbackLlmProvider::Health> FallbackLlmProvider::health() const {
    const std::lock_guard lock(mutex_);
    std::vector<Health> out;
    const auto now = Clock::now();
    for (const auto& s : slots_) {
        Health h;
        h.name = std::string(s.provider->name());
        h.ready = s.blocked_until <= now;
        h.cooldown_seconds = h.ready ? 0 : static_cast<int>(std::chrono::duration_cast<std::chrono::seconds>(s.blocked_until - now).count()) + 1;
        h.last_error = s.last_error;
        out.push_back(std::move(h));
    }
    return out;
}

Result<LlmResponse> FallbackLlmProvider::complete(const LlmRequest& request, std::stop_token token) {
    if (slots_.empty()) return Error{ErrorCode::ProviderUnavailable, "no LLM providers are configured"};
    if (!request.images.empty() && !supports_images()) {
        return Error{ErrorCode::ProviderUnavailable, "no configured provider can read images (Gemini can)"};
    }

    // Order: ready providers first (in the given order), cooling ones last.
    std::vector<std::size_t> order;
    {
        const std::lock_guard lock(mutex_);
        const auto now = Clock::now();
        for (std::size_t i = 0; i < slots_.size(); ++i) {
            if (!request.images.empty() && !slots_[i].provider->supports_images()) continue;
            if (slots_[i].blocked_until <= now) order.push_back(i);
        }
        for (std::size_t i = 0; i < slots_.size(); ++i) {
            if (!request.images.empty() && !slots_[i].provider->supports_images()) continue;
            if (slots_[i].blocked_until > now) order.push_back(i);
        }
    }

    const bool long_answer = !request.quick && (request.response_schema.has_value() || request.max_output_tokens > 2000);
    const auto hedge_after = long_answer ? options_.hedge_long : options_.hedge_quick;

    auto race = std::make_shared<Race>();
    std::stop_source stop_all;
    const std::stop_callback outer(token, [&stop_all] { stop_all.request_stop(); });
    std::vector<std::jthread> threads;
    std::size_t launched = 0;

    auto launch = [&](std::size_t k) {
        const std::size_t index = order[k];
        auto provider = slots_[index].provider;  // slots_ never changes size after construction
        threads.emplace_back([this, race, provider, index, request, tok = stop_all.get_token()] {
            auto result = provider->complete(request, tok);
            std::unique_lock lock(race->m);
            ++race->finished;
            if (result) {
                if (!race->winner) race->winner = std::make_pair(index, std::move(result).value());
            } else {
                const Error& e = result.error();
                lock.unlock();
                note_failure(index, e);
                lock.lock();
                if (worth_trying_next(e.code)) {
                    // "All providers failed" is the server's problem, not a bad request from the caller.
                    race->last_code = e.code == ErrorCode::InvalidArgument ? ErrorCode::ProviderUnavailable : e.code;
                    race->trail += (race->trail.empty() ? "" : "; ") + std::string(provider->name()) + ": " + e.message;
                    race->failed_since_last_launch = true;
                } else if (!race->fatal) {
                    race->fatal = e;
                }
            }
            race->cv.notify_all();
        });
        ++launched;
    };

    launch(0);
    auto last_launch = Clock::now();
    Result<LlmResponse> outcome = Error{ErrorCode::ProviderUnavailable, "no answer"};
    {
        std::unique_lock lock(race->m);
        for (;;) {
            if (race->winner || race->fatal) break;
            if (token.stop_requested()) break;
            if (race->finished == launched && launched == order.size()) break;  // everyone has answered, nobody won
            const bool all_launched_failed = race->finished == launched;
            if (launched < order.size() && (race->failed_since_last_launch || all_launched_failed || Clock::now() - last_launch >= hedge_after)) {
                race->failed_since_last_launch = false;
                lock.unlock();
                launch(launched);
                lock.lock();
                last_launch = Clock::now();
                continue;
            }
            const auto wake = launched < order.size() ? last_launch + hedge_after : Clock::now() + std::chrono::milliseconds(500);
            race->cv.wait_until(lock, std::min(wake, Clock::now() + std::chrono::milliseconds(500)));
        }
        if (race->winner) {
            note_success(race->winner->first);
            outcome = std::move(race->winner->second);
        } else if (token.stop_requested()) {
            outcome = Error{ErrorCode::Cancelled, "cancelled"};
        } else if (race->fatal) {
            outcome = *race->fatal;
        } else {
            outcome = Error{race->last_code, "all providers failed: " + race->trail};
        }
    }
    stop_all.request_stop();  // cancel the losers; the jthreads join when they go out of scope
    return outcome;
}

std::string FallbackLlmProvider::last_used() const {
    const std::lock_guard lock(mutex_);
    return last_used_;
}

}  // namespace podclass::providers
