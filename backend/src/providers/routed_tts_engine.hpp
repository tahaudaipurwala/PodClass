// routed_tts_engine.hpp - several speech engines behind one ITTSEngine: the local one (Kokoro + voice packs)
// and the optional cloud one. A request goes to the first engine that serves the voice's model.
#pragma once

#include <memory>
#include <vector>

#include "providers/tts_engine.hpp"

namespace podclass::providers {

class RoutedTtsEngine final : public ITTSEngine {
public:
    explicit RoutedTtsEngine(std::vector<std::shared_ptr<ITTSEngine>> engines) : engines_(std::move(engines)) {}

    [[nodiscard]] std::string_view name() const noexcept override { return "routed (local + cloud voices)"; }
    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override {
        for (const auto& e : engines_) {
            if (e->can_speak(language)) return true;
        }
        return false;
    }
    [[nodiscard]] bool has_engine(std::string_view engine) const noexcept override {
        for (const auto& e : engines_) {
            if (e->has_engine(engine)) return true;
        }
        return false;
    }
    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override {
        for (const auto& e : engines_) {
            if (e->has_engine(request.engine)) return e->synthesize(request, token);
        }
        return Error{ErrorCode::ProviderUnavailable, "no speech engine serves the voice model '" + request.engine + "'"};
    }

private:
    std::vector<std::shared_ptr<ITTSEngine>> engines_;
};

}  // namespace podclass::providers
