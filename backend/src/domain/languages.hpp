// languages.hpp - every language PodClass can write a lesson in, in one table.
//
// A language here means "the model can write the lesson in it" (any listed language) and, separately,
// "a voice can read it aloud" (only when the Voice Library has a voice for it - see voice.hpp). The
// two are NOT the same: a lesson in Mongolian is written and shown, but stays text-only because no
// openly licensed Mongolian voice is shipped. The student is told that, never given silence.
//
// Hinglish is a lesson style rather than a language: Hindi written in Latin letters on screen and
// spoken from a Devanagari copy (ADR 0007), so its script rules are special-cased where they matter.
#pragma once

#include <span>
#include <string_view>

namespace podclass {

enum class Script {
    Latin, Cyrillic, Greek, Arabic, Devanagari, Bengali, Tamil, Telugu, Malayalam, Thai, Georgian,
    Hangul, Kana, Han, Other
};

struct Language {
    std::string_view code;          // stable, URL-safe: "de", "ar-eg"
    std::string_view english_name;  // "German"
    std::string_view native_name;   // "Deutsch"
    Script script;                  // main script of the lesson text
    Script script2;                 // second script that is also normal (Japanese: Han + Kana); else == script
    bool rtl;                       // right-to-left (Arabic, Persian, Urdu)
    std::string_view region;        // "Europe" | "Asia" | "Middle East and Africa"
    std::string_view espeak;        // espeak-ng voice that turns this language's text into phonemes ("" = none)
    std::string_view whisper;       // Whisper language code for listening ("" = Whisper cannot do it)
    std::string_view note;          // honest one-liner shown to the student ("" = none)
};

class Languages {
public:
    [[nodiscard]] static std::span<const Language> all() noexcept;
    [[nodiscard]] static const Language* find(std::string_view code) noexcept;
    [[nodiscard]] static bool known(std::string_view code) noexcept { return find(code) != nullptr; }
    // Podcasts and long sessions have ONE text per turn, so a language whose spoken form differs from its
    // written form (Hinglish) cannot be used there: its Latin letters would be read as English.
    [[nodiscard]] static bool single_script_ok(std::string_view code) noexcept { return known(code) && code != "hinglish"; }
};

// Which script a Unicode letter belongs to (Script::Other for digits, punctuation, symbols, unknown).
[[nodiscard]] Script script_of(char32_t cp) noexcept;

}  // namespace podclass
