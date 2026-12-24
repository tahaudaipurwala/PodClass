// switchable_llm_provider.hpp - the language model the whole app talks to, which can be swapped while the server runs
// (Settings -> "Your own AI"). Calls already in flight finish on the provider they started with.
#pragma once

#include <memory>
#include <mutex>
#include <string>

#include "providers/llm_provider.hpp"

namespace podclass::providers {

class SwitchableLlmProvider final : public ILLMProvider {
public:
    explicit SwitchableLlmProvider(std::shared_ptr<ILLMProvider> initial = nullptr) : inner_(std::move(initial)) {}

    void set(std::shared_ptr<ILLMProvider> provider, std::string description) {
        const std::lock_guard lock(mutex_);
        inner_ = std::move(provider);
        description_ = std::move(description);
    }
    [[nodiscard]] std::string description() const {
        const std::lock_guard lock(mutex_);
        return description_;
    }
    [[nodiscard]] bool connected() const { return current() != nullptr; }
    [[nodiscard]] std::shared_ptr<ILLMProvider> inner() const { return current(); }

    [[nodiscard]] std::string_view name() const noexcept override { return "llm"; }
    [[nodiscard]] bool supports_images() const noexcept override {
        const auto p = current();
        return p != nullptr && p->supports_images();
    }
    Result<LlmResponse> complete(const LlmRequest& request, std::stop_token token) override {
        const auto p = current();
        if (!p) {
            return Error{ErrorCode::ProviderUnavailable,
                         "no AI is connected: add a Gemini key to backend/.env, or open Settings -> Your own AI"};
        }
        return p->complete(request, token);
    }

private:
    [[nodiscard]] std::shared_ptr<ILLMProvider> current() const {
        const std::lock_guard lock(mutex_);
        return inner_;
    }
    mutable std::mutex mutex_;
    std::shared_ptr<ILLMProvider> inner_;
    std::string description_;
};

}  // namespace podclass::providers
