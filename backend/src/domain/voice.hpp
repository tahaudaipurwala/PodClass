// voice.hpp - the Voice Library: the ORIGINAL synthetic voices PodClass can speak with (Module D).
//
// A voice here is a named persona on top of one engine speaker. Rules (SECURITY_AND_PRIVACY.md):
//   * only voices that ship with an openly licensed model (licence row in LICENCE_INVENTORY.md);
//   * no voice is named after, or described as imitating, a real person;
//   * there is no way to add a voice from a recording (no cloning).
// The engine's speaker numbers were read from the model's own metadata (ADR 0007), so a model update
// that renumbers speakers must fail the "engine speaker count" check in the engine, not silently
// speak with another voice.
#pragma once

#include <optional>
#include <span>
#include <string>
#include <string_view>

namespace podclass {

struct Voice {
    std::string_view id;            // stable, URL-safe: "hi-asha"
    std::string_view name;          // persona name shown to the student: "Asha"
    std::string_view language;      // language it speaks: a code from languages.hpp ("en", "hi", "de", ...)
    std::string_view description;   // one line, no real person named
    std::string_view engine;        // model: "kokoro-multi-lang-v1.0" or a voice-pack folder like "vits-piper-de_DE-thorsten-medium"
    int speaker_id;                 // index inside that engine's voice table
    std::string_view speaker_name;  // the model's own name for it (provenance, shown in docs)
    float default_speed;            // 1.0 = normal
    std::string_view licence_id;    // row key in LICENCE_INVENTORY.md section 5a
    std::string_view sample_text;   // what the preview says (a fixed sentence, never user input)
};

// The model every voice below belongs to, and how many speakers it must report when loaded.
inline constexpr std::string_view kVoiceEngine = "kokoro-multi-lang-v1.0";
inline constexpr int kVoiceEngineSpeakers = 54;

// A voice is either one of the Kokoro speakers above or a single-speaker voice PACK: a folder with one
// openly licensed model that speaks one language (downloaded by scripts/setup-speech.ps1).
[[nodiscard]] inline bool is_kokoro_voice(const Voice& v) noexcept { return v.engine == kVoiceEngine; }

class VoiceLibrary {
public:
    [[nodiscard]] static std::span<const Voice> all() noexcept;
    [[nodiscard]] static const Voice* find(std::string_view id) noexcept;

    // Voices that can speak a lesson written in `lesson_language` (any code in languages.hpp).
    // Hinglish is spoken by the Hindi voices (see ADR 0007), so it returns the "hi" ones; Egyptian
    // Arabic is spoken by the Standard Arabic voice.
    [[nodiscard]] static std::string_view speech_language(std::string_view lesson_language) noexcept;
    [[nodiscard]] static const Voice* default_for(std::string_view lesson_language) noexcept;
    // The voice a lesson is spoken with: `voice_id` if given (it must speak the language), else the
    // language's default. nullptr = unknown voice, wrong language, or no voice for the language.
    [[nodiscard]] static const Voice* resolve(std::string_view voice_id, std::string_view lesson_language) noexcept;
    [[nodiscard]] static bool speaks(const Voice& voice, std::string_view lesson_language) noexcept;
};

}  // namespace podclass
