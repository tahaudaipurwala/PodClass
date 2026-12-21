#include "domain/voice.hpp"

#include <array>
#include <deque>
#include <mutex>
#include <list>
#include <string>
#include <vector>

#include "domain/languages.hpp"

namespace podclass {
namespace {

// Kokoro speaker numbers: read from the model.onnx metadata (speaker_names) of kokoro-multi-lang-v1_0 on
// 9 and 16 December 2026: 3 af_heart, 13 am_eric, 24 bm_daniel, 28 ef_dora, 29 em_alex, 30 ff_siwis,
// 31 hf_alpha, 32 hf_beta, 33 hm_omega, 34 hm_psi, 35 if_sara, 36 im_nicola, 42 pf_dora, 43 pm_alex.
// A test pins this table; the engine checks the speaker count at load.
//
// Cloud voices (engine "gemini-tts") are Google Gemini voices for languages with no local voice; speaker_id indexes
// the 30 prebuilt names (3 Kore, 1 Puck). They need the Gemini key and send the text to Google.
//
// Voice-pack voices (engine = the pack's folder name) are single-speaker Piper models run by the same
// sherpa-onnx library. Their persona names are plain, neutral first names and make no claim about
// gender or age that was not checked; "speaker_name" is the model's own label (provenance).
constexpr auto kVoices = std::to_array<Voice>({
    {"en-maya", "Maya", "en", "Warm, clear female voice for English lessons", kVoiceEngine, 3, "af_heart", 1.0F,
     "kokoro-multi-lang-v1.0",
     "Hello, I am Maya. Let us learn something new together."},
    {"en-daniel", "Daniel", "en", "Calm male voice with a British accent", kVoiceEngine, 24, "bm_daniel", 1.0F,
     "kokoro-multi-lang-v1.0",
     "Hello, I am Daniel. Let us learn something new together."},
    {"en-eli", "Eli", "en", "Bright, friendly male voice with an American accent", kVoiceEngine, 13, "am_eric", 1.0F,
     "kokoro-multi-lang-v1.0",
     "Hello, I am Eli. Let us learn something new together."},
    {"hi-asha", "Asha", "hi", "Friendly female Hindi voice", kVoiceEngine, 31, "hf_alpha", 0.95F,
     "kokoro-multi-lang-v1.0",
     "नमस्ते, मैं आशा हूँ। आइए मिलकर कुछ नया सीखें।"},
    {"hi-meera", "Meera", "hi", "Soft female Hindi voice", kVoiceEngine, 32, "hf_beta", 0.95F,
     "kokoro-multi-lang-v1.0",
     "नमस्ते, मैं मीरा हूँ। आइए मिलकर कुछ नया सीखें।"},
    {"hi-ravi", "Ravi", "hi", "Steady male Hindi voice", kVoiceEngine, 33, "hm_omega", 0.95F,
     "kokoro-multi-lang-v1.0",
     "नमस्ते, मैं रवि हूँ। आइए मिलकर कुछ नया सीखें।"},
    {"hi-kabir", "Kabir", "hi", "Deeper male Hindi voice", kVoiceEngine, 34, "hm_psi", 0.95F,
     "kokoro-multi-lang-v1.0",
     "नमस्ते, मैं कबीर हूँ। आइए मिलकर कुछ नया सीखें।"},
    {"es-lucia", "Lucía", "es", "Warm female Spanish voice", kVoiceEngine, 28, "ef_dora", 1.0F, "kokoro-multi-lang-v1.0",
     "Hola, soy Lucía. Aprendamos algo nuevo juntos."},
    {"es-alex", "Álex", "es", "Calm male Spanish voice", kVoiceEngine, 29, "em_alex", 1.0F, "kokoro-multi-lang-v1.0",
     "Hola, soy Álex. Aprendamos algo nuevo juntos."},
    {"fr-camille", "Camille", "fr", "Clear female French voice", kVoiceEngine, 30, "ff_siwis", 1.0F, "kokoro-multi-lang-v1.0",
     "Bonjour, je suis Camille. Apprenons quelque chose de nouveau ensemble."},
    {"it-giulia", "Giulia", "it", "Friendly female Italian voice", kVoiceEngine, 35, "if_sara", 1.0F, "kokoro-multi-lang-v1.0",
     "Ciao, sono Giulia. Impariamo qualcosa di nuovo insieme."},
    {"it-marco", "Marco", "it", "Calm male Italian voice", kVoiceEngine, 36, "im_nicola", 1.0F, "kokoro-multi-lang-v1.0",
     "Ciao, sono Marco. Impariamo qualcosa di nuovo insieme."},
    {"pt-beatriz", "Beatriz", "pt", "Friendly female Portuguese voice (Brazil)", kVoiceEngine, 42, "pf_dora", 1.0F, "kokoro-multi-lang-v1.0",
     "Olá, eu sou a Beatriz. Vamos aprender algo novo juntos."},
    {"pt-pedro", "Pedro", "pt", "Calm male Portuguese voice (Brazil)", kVoiceEngine, 43, "pm_alex", 1.0F, "kokoro-multi-lang-v1.0",
     "Olá, eu sou o Pedro. Vamos aprender algo novo juntos."},
    {"de-sam", "Sam", "de", "Clear German voice", "vits-piper-de_DE-thorsten-medium", 0, "de_DE-thorsten-medium", 1.0F, "piper-de_DE-thorsten-medium",
     "Hallo, ich bin Sam. Lass uns gemeinsam etwas Neues lernen."},
    {"de-kim", "Kim", "de", "Second German voice, a little brighter", "vits-piper-de_DE-kerstin-low", 0, "de_DE-kerstin-low", 1.0F, "piper-de_DE-kerstin-low",
     "Hallo, ich bin Kim. Lass uns gemeinsam etwas Neues lernen."},
    {"ru-sam", "Sam", "ru", "Clear Russian voice", "vits-piper-ru_RU-denis-medium", 0, "ru_RU-denis-medium", 1.0F, "piper-ru_RU-denis-medium",
     "Здравствуйте, я Сэм. Давайте вместе узнаем что-нибудь новое."},
    {"tr-sam", "Sam", "tr", "Clear Turkish voice", "vits-piper-tr_TR-fettah-medium", 0, "tr_TR-fettah-medium", 1.0F, "piper-tr_TR-fettah-medium",
     "Merhaba, ben Sam. Birlikte yeni bir şey öğrenelim."},
    {"nl-sam", "Sam", "nl", "Clear Dutch voice", "vits-piper-nl_NL-pim-medium", 0, "nl_NL-pim-medium", 1.0F, "piper-nl_NL-pim-medium",
     "Hallo, ik ben Sam. Laten we samen iets nieuws leren."},
    {"uk-sam", "Sam", "uk", "Clear Ukrainian voice", "vits-piper-uk_UA-ukrainian_tts-medium", 0, "uk_UA-ukrainian_tts-medium", 1.0F, "piper-uk_UA-ukrainian_tts-medium",
     "Привіт, я Сем. Давайте разом дізнаємося щось нове."},
    {"pl-sam", "Sam", "pl", "Clear Polish voice", "vits-piper-pl_PL-darkman-medium", 0, "pl_PL-darkman-medium", 1.0F, "piper-pl_PL-darkman-medium",
     "Cześć, jestem Sam. Nauczmy się razem czegoś nowego."},
    {"cs-sam", "Sam", "cs", "Clear Czech voice", "vits-piper-cs_CZ-jirka-medium", 0, "cs_CZ-jirka-medium", 1.0F, "piper-cs_CZ-jirka-medium",
     "Ahoj, jsem Sam. Pojďme se spolu naučit něco nového."},
    {"sk-sam", "Sam", "sk", "Clear Slovak voice", "vits-piper-sk_SK-lili-medium", 0, "sk_SK-lili-medium", 1.0F, "piper-sk_SK-lili-medium",
     "Ahoj, som Sam. Poďme sa spolu naučiť niečo nové."},
    {"sl-sam", "Sam", "sl", "Clear Slovenian voice", "vits-piper-sl_SI-artur-medium", 0, "sl_SI-artur-medium", 1.0F, "piper-sl_SI-artur-medium",
     "Živjo, jaz sem Sam. Naučimo se skupaj nekaj novega."},
    {"sv-sam", "Sam", "sv", "Clear Swedish voice", "vits-piper-sv_SE-nst-medium", 0, "sv_SE-nst-medium", 1.0F, "piper-sv_SE-nst-medium",
     "Hej, jag heter Sam. Låt oss lära oss något nytt tillsammans."},
    {"da-sam", "Sam", "da", "Clear Danish voice", "vits-piper-da_DK-talesyntese-medium", 0, "da_DK-talesyntese-medium", 1.0F, "piper-da_DK-talesyntese-medium",
     "Hej, jeg hedder Sam. Lad os lære noget nyt sammen."},
    {"no-sam", "Sam", "no", "Clear Norwegian voice", "vits-piper-no_NO-talesyntese-medium", 0, "no_NO-talesyntese-medium", 1.0F, "piper-no_NO-talesyntese-medium",
     "Hei, jeg heter Sam. La oss lære noe nytt sammen."},
    {"fi-sam", "Sam", "fi", "Clear Finnish voice", "vits-piper-fi_FI-harri-medium", 0, "fi_FI-harri-medium", 1.0F, "piper-fi_FI-harri-medium",
     "Hei, olen Sam. Opitaan yhdessä jotain uutta."},
    {"ro-sam", "Sam", "ro", "Clear Romanian voice", "vits-piper-ro_RO-mihai-medium", 0, "ro_RO-mihai-medium", 1.0F, "piper-ro_RO-mihai-medium",
     "Salut, eu sunt Sam. Hai să învățăm ceva nou împreună."},
    {"hu-sam", "Sam", "hu", "Clear Hungarian voice", "vits-piper-hu_HU-anna-medium", 0, "hu_HU-anna-medium", 1.0F, "piper-hu_HU-anna-medium",
     "Szia, én Sam vagyok. Tanuljunk együtt valami újat."},
    {"fa-sam", "Sam", "fa", "Clear Persian voice", "vits-piper-fa_IR-amir-medium", 0, "fa_IR-amir-medium", 1.0F, "piper-fa_IR-amir-medium",
     "سلام، من سم هستم. بیایید با هم چیز تازه‌ای یاد بگیریم."},
    {"vi-sam", "Sam", "vi", "Clear Vietnamese voice", "vits-piper-vi_VN-vais1000-medium", 0, "vi_VN-vais1000-medium", 1.0F, "piper-vi_VN-vais1000-medium",
     "Xin chào, tôi là Sam. Chúng ta hãy cùng học điều gì đó mới nhé."},
    {"ja-kore", "Kore", "ja", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "こんにちは。一緒に新しいことを学びましょう。"},
    {"ja-puck", "Puck", "ja", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "こんにちは。一緒に新しいことを学びましょう。"},
    {"zh-kore", "Kore", "zh", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "你好，我们一起来学习新东西吧。"},
    {"zh-puck", "Puck", "zh", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "你好，我们一起来学习新东西吧。"},
    {"ko-kore", "Kore", "ko", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "안녕하세요. 함께 새로운 것을 배워 봐요."},
    {"ko-puck", "Puck", "ko", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "안녕하세요. 함께 새로운 것을 배워 봐요."},
    {"ar-kore", "Kore", "ar", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "مرحبًا، هيا نتعلم شيئًا جديدًا معًا."},
    {"ar-puck", "Puck", "ar", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "مرحبًا، هيا نتعلم شيئًا جديدًا معًا."},
    {"id-kore", "Kore", "id", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Halo, mari kita belajar sesuatu yang baru bersama."},
    {"id-puck", "Puck", "id", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Halo, mari kita belajar sesuatu yang baru bersama."},
    {"bn-kore", "Kore", "bn", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "হ্যালো, চলো একসঙ্গে নতুন কিছু শিখি।"},
    {"bn-puck", "Puck", "bn", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "হ্যালো, চলো একসঙ্গে নতুন কিছু শিখি।"},
    {"ta-kore", "Kore", "ta", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "வணக்கம், நாம் சேர்ந்து புதிதாக ஏதாவது கற்றுக்கொள்வோம்."},
    {"ta-puck", "Puck", "ta", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "வணக்கம், நாம் சேர்ந்து புதிதாக ஏதாவது கற்றுக்கொள்வோம்."},
    {"te-kore", "Kore", "te", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "హలో, మనం కలిసి కొత్తగా ఏదైనా నేర్చుకుందాం."},
    {"te-puck", "Puck", "te", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "హలో, మనం కలిసి కొత్తగా ఏదైనా నేర్చుకుందాం."},
    {"mr-kore", "Kore", "mr", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "नमस्कार, चला एकत्र काहीतरी नवीन शिकूया."},
    {"mr-puck", "Puck", "mr", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "नमस्कार, चला एकत्र काहीतरी नवीन शिकूया."},
    {"ur-kore", "Kore", "ur", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "ہیلو، آئیے مل کر کچھ نیا سیکھتے ہیں۔"},
    {"ur-puck", "Puck", "ur", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "ہیلو، آئیے مل کر کچھ نیا سیکھتے ہیں۔"},
    {"th-kore", "Kore", "th", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "สวัสดี มาเรียนรู้สิ่งใหม่ ๆ ด้วยกันเถอะ"},
    {"th-puck", "Puck", "th", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "สวัสดี มาเรียนรู้สิ่งใหม่ ๆ ด้วยกันเถอะ"},
    {"mn-kore", "Kore", "mn", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Сайн байна уу, хамтдаа шинэ зүйл сурцгаая."},
    {"mn-puck", "Puck", "mn", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Сайн байна уу, хамтдаа шинэ зүйл сурцгаая."},
    {"el-kore", "Kore", "el", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Γεια σου, ας μάθουμε κάτι καινούργιο μαζί."},
    {"el-puck", "Puck", "el", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Γεια σου, ας μάθουμε κάτι καινούργιο μαζί."},
    {"ka-kore", "Kore", "ka", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "გამარჯობა, მოდი, ერთად ვისწავლოთ რაღაც ახალი."},
    {"ka-puck", "Puck", "ka", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "გამარჯობა, მოდი, ერთად ვისწავლოთ რაღაც ახალი."},
    {"kk-kore", "Kore", "kk", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Сәлем, бірге жаңа нәрсе үйренейік."},
    {"kk-puck", "Puck", "kk", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Сәлем, бірге жаңа нәрсе үйренейік."},
    {"ne-kore", "Kore", "ne", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "नमस्ते, आउनुहोस्, सँगै केही नयाँ सिकौं।"},
    {"ne-puck", "Puck", "ne", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "नमस्ते, आउनुहोस्, सँगै केही नयाँ सिकौं।"},
    {"sw-kore", "Kore", "sw", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Habari, tujifunze kitu kipya pamoja."},
    {"sw-puck", "Puck", "sw", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Habari, tujifunze kitu kipya pamoja."},
    {"ml-kore", "Kore", "ml", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "ഹലോ, നമുക്ക് ഒരുമിച്ച് പുതിയ എന്തെങ്കിലും പഠിക്കാം."},
    {"ml-puck", "Puck", "ml", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "ഹലോ, നമുക്ക് ഒരുമിച്ച് പുതിയ എന്തെങ്കിലും പഠിക്കാം."},
    {"ca-kore", "Kore", "ca", "Firm cloud voice (Google Gemini)", "gemini-tts", 3, "Kore", 1.0F, "gemini-tts-cloud",
     "Hola, aprenguem alguna cosa nova junts."},
    {"ca-puck", "Puck", "ca", "Upbeat cloud voice (Google Gemini)", "gemini-tts", 1, "Puck", 1.0F, "gemini-tts-cloud",
     "Hola, aprenguem alguna cosa nova junts."},
});

}  // namespace

namespace {

// Every catalogue language also gets Google's eight best-known prebuilt voices (the same Gemini key speaks them
// all), so a learner can pick a bright, calm, firm or upbeat voice in German as easily as in Japanese. They are
// generated once from the hand-written table above (the sample sentence of each language is reused) and appended
// AFTER it, so a language's default voice never changes.
struct CloudStyle {
    const char* name;
    const char* id;
    int speaker;
    const char* style;
};
constexpr std::array<CloudStyle, 8> kCloudStyles = {{
    {"Kore", "kore", 3, "Firm"},       {"Puck", "puck", 1, "Upbeat"},     {"Aoede", "aoede", 7, "Breezy"},
    {"Charon", "charon", 2, "Informative"}, {"Leda", "leda", 5, "Youthful"}, {"Fenrir", "fenrir", 4, "Excitable"},
    {"Zephyr", "zephyr", 0, "Bright"}, {"Orus", "orus", 6, "Firm"},
}};

const std::vector<Voice>& merged_voices() {
    static const struct Built {
        std::deque<std::string> owned;  // stable storage for the generated ids and descriptions
        std::vector<Voice> voices;
        Built() {
            voices.assign(kVoices.begin(), kVoices.end());
            for (const auto& lang : Languages::all()) {
                if (lang.code == "hinglish" || lang.code == "ar-eg") continue;  // spoken by hi / ar voices
                const Voice* base = nullptr;
                for (const auto& v : kVoices) {
                    if (v.language == lang.code) { base = &v; break; }
                }
                if (base == nullptr) continue;
                for (const auto& st : kCloudStyles) {
                    const std::string id = std::string(lang.code) + "-" + st.id;
                    bool exists = false;
                    for (const auto& v : kVoices) exists = exists || v.id == id;
                    if (exists) continue;
                    owned.push_back(id);
                    const std::string_view id_view = owned.back();
                    owned.push_back(std::string(st.style) + " cloud voice in " + std::string(lang.english_name) + " (Google Gemini)");
                    const std::string_view desc = owned.back();
                    voices.push_back({id_view, st.name, lang.code, desc, "gemini-tts", st.speaker, st.name, 1.0F,
                                      "gemini-tts-cloud", base->sample_text});
                }
            }
        }
    } built;
    return built.voices;
}

}  // namespace

std::span<const Voice> VoiceLibrary::all() noexcept { return merged_voices(); }

namespace {
struct OwnEntry {
    std::string id, name, language, description, sample_text;
    Voice voice;
    bool active = true;
};
std::mutex& own_mutex() { static std::mutex m; return m; }
std::list<OwnEntry>& own_entries() { static std::list<OwnEntry> l; return l; }  // list: nodes never move
}  // namespace

void VoiceLibrary::add_own(std::string id, std::string name, std::string language, std::string description, std::string sample_text) {
    const std::lock_guard lock(own_mutex());
    for (auto& e : own_entries()) {
        if (e.id == id) { e.active = true; return; }
    }
    auto& e = own_entries().emplace_back();
    e.id = std::move(id);
    e.name = std::move(name);
    e.language = std::move(language);
    e.description = std::move(description);
    e.sample_text = std::move(sample_text);
    e.voice = Voice{e.id, e.name, e.language, e.description, kOwnVoiceEngine, 0, e.name, 1.0F, "own-consented", e.sample_text};
}

void VoiceLibrary::remove_own(std::string_view id) {
    const std::lock_guard lock(own_mutex());
    for (auto& e : own_entries()) {
        if (e.id == id) e.active = false;
    }
}

const Voice* VoiceLibrary::find(std::string_view id) noexcept {
    for (const auto& v : merged_voices()) {
        if (v.id == id) return &v;
    }
    if (is_own(id)) {
        const std::lock_guard lock(own_mutex());
        for (const auto& e : own_entries()) {
            if (e.active && e.id == id) return &e.voice;
        }
    }
    return nullptr;
}

std::string_view VoiceLibrary::speech_language(std::string_view lesson_language) noexcept {
    if (lesson_language == "hinglish") return "hi";
    if (lesson_language == "ar-eg") return "ar";
    return lesson_language;
}

const Voice* VoiceLibrary::default_for(std::string_view lesson_language) noexcept {
    const auto language = speech_language(lesson_language);
    for (const auto& v : merged_voices()) {
        if (v.language == language) return &v;
    }
    return nullptr;
}

const Voice* VoiceLibrary::resolve(std::string_view voice_id, std::string_view lesson_language) noexcept {
    if (voice_id.empty()) return default_for(lesson_language);
    const Voice* v = find(voice_id);
    return (v != nullptr && speaks(*v, lesson_language)) ? v : nullptr;
}

bool VoiceLibrary::speaks(const Voice& voice, std::string_view lesson_language) noexcept {
    return voice.language == speech_language(lesson_language);
}

}  // namespace podclass
