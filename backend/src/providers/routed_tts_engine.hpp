// routed_tts_engine.hpp - several speech engines behind one ITTSEngine: the local one (Kokoro + voice packs)
// and the optional cloud one. A request goes to the first engine that serves the voice's model.
#pragma once

#include <algorithm>

#include <memory>
#include <vector>

#include "domain/voice.hpp"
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
            if (e->has_engine(engine) || e->is_fallback()) return true;  // a fallback voices what a missing pack cannot
        }
        return false;
    }
    [[nodiscard]] int parallelism() const noexcept override {
        int most = 1;
        for (const auto& e : engines_) most = std::max(most, e->parallelism());
        return most;
    }
    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override {
        for (const auto& e : engines_) {
            if (e->has_engine(request.engine)) return e->synthesize(request, token);
        }
        // The voice's own model is not installed (or the server was built without local speech): let the fallback
        // (Google cloud voices) speak it, with a stable voice that differs between the voices of one language.
        for (const auto& e : engines_) {
            if (e->is_fallback() && e->can_speak(request.language)) {
                TtsRequest moved = request;
                moved.engine = std::string(kFallbackEngine);
                moved.speaker_id = fallback_speaker(request.voice_id, request.language);
                return e->synthesize(moved, token);
            }
        }
        return Error{ErrorCode::ProviderUnavailable, "no speech engine serves the voice model '" + request.engine + "'"};
    }

    static constexpr std::string_view kFallbackEngine = "gemini-tts";

    // Index into Google's voice names: Kore, Puck, Aoede, Charon, Leda, Fenrir, Zephyr, Orus (women and men alternate).
    static int fallback_speaker(std::string_view voice_id, std::string_view language) {
        static constexpr int kOrder[] = {3, 1, 7, 2, 5, 4, 0, 6};
        std::size_t ordinal = 0;
        for (const auto& v : VoiceLibrary::all()) {
            if (v.id == voice_id) break;
            if (v.language == VoiceLibrary::speech_language(language) && v.engine != kFallbackEngine) ++ordinal;
        }
        return kOrder[ordinal % 8];
    }

private:
    std::vector<std::shared_ptr<ITTSEngine>> engines_;
};

}  // namespace podclass::providers
