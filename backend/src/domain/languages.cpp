#include "domain/languages.hpp"

#include <array>

namespace podclass {
namespace {

constexpr auto L = [](std::string_view code, std::string_view en, std::string_view native, Script s, Script s2, bool rtl,
                      std::string_view region, std::string_view espeak, std::string_view whisper,
                      std::string_view note) { return Language{code, en, native, s, s2, rtl, region, espeak, whisper, note}; };

constexpr std::string_view kEu = "Europe";
constexpr std::string_view kAs = "Asia";
constexpr std::string_view kMe = "Middle East and Africa";

// espeak-ng codes were checked against `espeak-ng --voices` (December 2026). Whisper codes are Whisper's own.
constexpr std::array kLanguages{
    L("en", "English", "English", Script::Latin, Script::Latin, false, kEu, "en-us", "en", ""),
    L("de", "German", "Deutsch", Script::Latin, Script::Latin, false, kEu, "de", "de", ""),
    L("fr", "French", "Français", Script::Latin, Script::Latin, false, kEu, "fr-fr", "fr", ""),
    L("es", "Spanish", "Español", Script::Latin, Script::Latin, false, kEu, "es", "es", ""),
    L("it", "Italian", "Italiano", Script::Latin, Script::Latin, false, kEu, "it", "it", ""),
    L("pt", "Portuguese", "Português", Script::Latin, Script::Latin, false, kEu, "pt-br", "pt", ""),
    L("nl", "Dutch", "Nederlands", Script::Latin, Script::Latin, false, kEu, "nl", "nl", ""),
    L("pl", "Polish", "Polski", Script::Latin, Script::Latin, false, kEu, "pl", "pl", ""),
    L("cs", "Czech", "Čeština", Script::Latin, Script::Latin, false, kEu, "cs", "cs", ""),
    L("sk", "Slovak", "Slovenčina", Script::Latin, Script::Latin, false, kEu, "sk", "sk", ""),
    L("sl", "Slovenian", "Slovenščina", Script::Latin, Script::Latin, false, kEu, "sl", "sl", ""),
    L("sv", "Swedish", "Svenska", Script::Latin, Script::Latin, false, kEu, "sv", "sv", ""),
    L("da", "Danish", "Dansk", Script::Latin, Script::Latin, false, kEu, "da", "da", ""),
    L("no", "Norwegian", "Norsk", Script::Latin, Script::Latin, false, kEu, "nb", "no", ""),
    L("fi", "Finnish", "Suomi", Script::Latin, Script::Latin, false, kEu, "fi", "fi", ""),
    L("ro", "Romanian", "Română", Script::Latin, Script::Latin, false, kEu, "ro", "ro", ""),
    L("hu", "Hungarian", "Magyar", Script::Latin, Script::Latin, false, kEu, "hu", "hu", ""),
    L("ca", "Catalan", "Català", Script::Latin, Script::Latin, false, kEu, "ca", "ca", ""),
    L("ru", "Russian", "Русский", Script::Cyrillic, Script::Cyrillic, false, kEu, "ru", "ru", ""),
    L("uk", "Ukrainian", "Українська", Script::Cyrillic, Script::Cyrillic, false, kEu, "uk", "uk", ""),
    L("el", "Greek", "Ελληνικά", Script::Greek, Script::Greek, false, kEu, "el", "el", ""),
    L("tr", "Turkish", "Türkçe", Script::Latin, Script::Latin, false, kEu, "tr", "tr", ""),
    L("ka", "Georgian", "ქართული", Script::Georgian, Script::Georgian, false, kEu, "ka", "ka", ""),
    L("hi", "Hindi", "हिन्दी", Script::Devanagari, Script::Devanagari, false, kAs, "hi", "hi", ""),
    L("hinglish", "Hinglish (Hindi in English letters)", "Hinglish", Script::Latin, Script::Latin, false, kAs, "hi", "hi",
      "Shown in English letters, spoken by a Hindi voice."),
    L("bn", "Bengali", "বাংলা", Script::Bengali, Script::Bengali, false, kAs, "bn", "bn", ""),
    L("ta", "Tamil", "தமிழ்", Script::Tamil, Script::Tamil, false, kAs, "ta", "ta", ""),
    L("te", "Telugu", "తెలుగు", Script::Telugu, Script::Telugu, false, kAs, "te", "te", ""),
    L("ml", "Malayalam", "മലയാളം", Script::Malayalam, Script::Malayalam, false, kAs, "ml", "ml", ""),
    L("mr", "Marathi", "मराठी", Script::Devanagari, Script::Devanagari, false, kAs, "mr", "mr", ""),
    L("ne", "Nepali", "नेपाली", Script::Devanagari, Script::Devanagari, false, kAs, "ne", "ne", ""),
    L("ur", "Urdu", "اردو", Script::Arabic, Script::Arabic, true, kAs, "ur", "ur", ""),
    L("ja", "Japanese", "日本語", Script::Kana, Script::Han, false, kAs, "ja", "ja", ""),
    L("zh", "Chinese (Mandarin)", "中文", Script::Han, Script::Han, false, kAs, "cmn", "zh", ""),
    L("ko", "Korean", "한국어", Script::Hangul, Script::Han, false, kAs, "ko", "ko", ""),
    L("mn", "Mongolian", "Монгол", Script::Cyrillic, Script::Cyrillic, false, kAs, "", "mn", ""),
    L("th", "Thai", "ไทย", Script::Thai, Script::Thai, false, kAs, "th", "th", ""),
    L("vi", "Vietnamese", "Tiếng Việt", Script::Latin, Script::Latin, false, kAs, "vi", "vi", ""),
    L("id", "Indonesian", "Bahasa Indonesia", Script::Latin, Script::Latin, false, kAs, "id", "id", ""),
    L("kk", "Kazakh", "Қазақша", Script::Cyrillic, Script::Cyrillic, false, kAs, "kk", "kk", ""),
    L("ar", "Arabic", "العربية", Script::Arabic, Script::Arabic, true, kMe, "ar", "ar", ""),
    L("ar-eg", "Arabic (Egyptian)", "مصري", Script::Arabic, Script::Arabic, true, kMe, "ar", "ar",
      "Written in Egyptian style; the voice speaks Standard Arabic, so it will not sound Egyptian."),
    L("fa", "Persian", "فارسی", Script::Arabic, Script::Arabic, true, kMe, "fa", "fa", ""),
    L("sw", "Swahili", "Kiswahili", Script::Latin, Script::Latin, false, kMe, "sw", "sw", ""),
};

}  // namespace

std::span<const Language> Languages::all() noexcept { return kLanguages; }

const Language* Languages::find(std::string_view code) noexcept {
    for (const auto& l : kLanguages) {
        if (l.code == code) return &l;
    }
    return nullptr;
}

Script script_of(char32_t cp) noexcept {
    const auto in = [cp](char32_t a, char32_t b) { return cp >= a && cp <= b; };
    if ((in('A', 'Z') || in('a', 'z')) || (in(0x00C0, 0x024F) && cp != 0x00D7 && cp != 0x00F7) || in(0x1E00, 0x1EFF)) {
        return Script::Latin;
    }
    if (in(0x0400, 0x052F)) return Script::Cyrillic;
    if (in(0x0370, 0x03FF) || in(0x1F00, 0x1FFF)) return Script::Greek;
    if (in(0x0600, 0x06FF) || in(0x0750, 0x077F) || in(0xFB50, 0xFDFF) || in(0xFE70, 0xFEFF)) {
        return (in(0x0660, 0x0669) || in(0x06F0, 0x06F9)) ? Script::Other : Script::Arabic;  // digits are not letters
    }
    if (in(0x0900, 0x097F)) return in(0x0964, 0x096F) ? Script::Other : Script::Devanagari;  // dandas and digits
    if (in(0x0980, 0x09FF)) return in(0x09E6, 0x09EF) ? Script::Other : Script::Bengali;
    if (in(0x0B80, 0x0BFF)) return in(0x0BE6, 0x0BEF) ? Script::Other : Script::Tamil;
    if (in(0x0C00, 0x0C7F)) return in(0x0C66, 0x0C6F) ? Script::Other : Script::Telugu;
    if (in(0x0D00, 0x0D7F)) return in(0x0D66, 0x0D6F) ? Script::Other : Script::Malayalam;
    if (in(0x0E00, 0x0E7F)) return in(0x0E50, 0x0E59) ? Script::Other : Script::Thai;
    if (in(0x10A0, 0x10FF)) return Script::Georgian;
    if (in(0xAC00, 0xD7AF) || in(0x1100, 0x11FF) || in(0x3130, 0x318F)) return Script::Hangul;
    if (in(0x3040, 0x30FF)) return Script::Kana;
    if (in(0x4E00, 0x9FFF) || in(0x3400, 0x4DBF)) return Script::Han;
    return Script::Other;
}

}  // namespace podclass
