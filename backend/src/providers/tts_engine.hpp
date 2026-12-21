// tts_engine.hpp - ITTSEngine, the interface every text-to-speech backend
// implements (sherpa-onnx now; Gemini TTS optional later). See ADR 0002.
//
// Only ORIGINAL synthetic voices and consented voice datasets are allowed
// (SECURITY_AND_PRIVACY.md). There is deliberately no "clone a voice from this
// audio" parameter on this interface. The one exception is a person's OWN voice
// (own_voice_service): the clone engine reads the reference recording from the
// server's own consented store by voice id, never from a request, and only that
// person can pick it. See docs/adr/0010-own-voice-consent.md.
#pragma once

#include <stop_token>
#include <string>
#include <string_view>

#include "audio/audio_clip.hpp"
#include "domain/result.hpp"

namespace podclass::providers {

struct TtsRequest {
    std::string text;      // plain spoken words (a Segment's spoken_text)
    std::string language;  // a code from domain/languages.hpp: "en", "hi", "hinglish", "de", ...
    std::string voice_id;  // the Voice Library id, e.g. "de-sam"; lets a fallback engine pick a stable voice
    std::string engine;    // the voice's model (Voice::engine); empty = the default Kokoro model
    int speaker_id = 0;    // engine-specific voice index (the Voice Library maps persona -> number)
    float speed = 1.0F;    // 1.0 normal; >1 faster
};

class ITTSEngine {
public:
    virtual ~ITTSEngine() = default;

    [[nodiscard]] virtual std::string_view name() const noexcept = 0;

    // Can this engine speak a lesson written in `language` (any code in languages.hpp) right now?
    // The voice list uses it to grey out voices; a lesson in a language it cannot speak stays text-only.
    [[nodiscard]] virtual bool can_speak(std::string_view language) const noexcept {
        return language == "en";
    }

    // A fallback engine can voice ANY voice of a language it can speak when the voice's own model is missing
    // (the Google cloud engine does this, so a missing local voice pack never means silence).
    [[nodiscard]] virtual bool is_fallback() const noexcept { return false; }

    // Is the model named `engine` (Voice::engine) installed and loadable? Lets the voice list grey out
    // single voices, not only whole languages. Default: yes.
    [[nodiscard]] virtual bool has_engine(std::string_view engine) const noexcept {
        (void)engine;
        return true;
    }

    // How many requests may run at once. Local engines are serialised inside, so 1; a cloud engine answers
    // several at a time, which turns a minutes-long lesson render into seconds.
    [[nodiscard]] virtual int parallelism() const noexcept { return 1; }

    // Renders one piece of text to audio. Must return ErrorCode::Cancelled
    // promptly once `token` is stopped (the interrupt feature depends on it).
    virtual Result<audio::AudioClip> synthesize(const TtsRequest& request,
                                                std::stop_token token) = 0;

protected:
    ITTSEngine() = default;
    ITTSEngine(const ITTSEngine&) = default;
    ITTSEngine& operator=(const ITTSEngine&) = default;
};

}  // namespace podclass::providers
