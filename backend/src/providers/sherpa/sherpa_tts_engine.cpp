#include "providers/sherpa/sherpa_tts_engine.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <cstdint>
#include <vector>
#include <cstring>
#include <fstream>
#include <memory>
#include <mutex>
#include <string>

#include "domain/languages.hpp"
#include "domain/voice.hpp"
#include "sherpa-onnx/c-api/c-api.h"

namespace podclass::providers {
namespace {

// RAII owner of the C handle: the C API needs an explicit Destroy call.
struct TtsDeleter {
    void operator()(const SherpaOnnxOfflineTts* p) const noexcept {
        SherpaOnnxDestroyOfflineTts(p);
    }
};
struct AudioDeleter {
    void operator()(const SherpaOnnxGeneratedAudio* p) const noexcept {
        SherpaOnnxDestroyOfflineTtsGeneratedAudio(p);
    }
};

// Called by sherpa-onnx after each chunk. Returning 0 stops generation.
int32_t progress_callback(const float* /*samples*/, int32_t /*n*/, float /*progress*/, void* arg) {
    const auto* token = static_cast<const std::stop_token*>(arg);
    return token->stop_requested() ? 0 : 1;
}

// The Kokoro model: English from its lexicon, other languages from espeak-ng phonemes.
class SherpaTtsEngine final : public ITTSEngine {
public:
    SherpaTtsEngine(std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts, int speakers,
                    std::shared_ptr<IPhonemizer> phonemizer)
        : tts_(std::move(tts)), speakers_(speakers), phonemizer_(std::move(phonemizer)) {}

    [[nodiscard]] std::string_view name() const noexcept override { return "sherpa-onnx/kokoro-multi-lang"; }

    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override {
        if (language == "en") return true;
        return phonemizer_ != nullptr && kokoro_language(language);
    }

    // Languages Kokoro has voices for besides English (all go through espeak-ng phonemes).
    static bool kokoro_language(std::string_view language) noexcept {
        const auto speech = VoiceLibrary::speech_language(language);
        return speech == "hi" || speech == "es" || speech == "fr" || speech == "it" || speech == "pt";
    }

    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override {
        if (token.stop_requested()) {
            return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        }
        if (request.text.empty()) {
            return Error{ErrorCode::InvalidArgument, "there is no text to speak"};
        }
        if (!can_speak(request.language)) {
            return Error{ErrorCode::InvalidArgument,
                         "no installed voice for language '" + request.language +
                             "' (needs espeak-ng for non-English; see PODCLASS_ESPEAK_PATH)"};
        }
        if (request.speaker_id < 0 || request.speaker_id >= speakers_) {
            return Error{ErrorCode::InvalidArgument,
                         "speaker_id must be 0.." + std::to_string(speakers_ - 1)};
        }
        if (!(request.speed >= 0.5F && request.speed <= 2.0F)) {
            return Error{ErrorCode::InvalidArgument, "speed must be between 0.5 and 2.0"};
        }

        SherpaOnnxGenerationConfig cfg;
        std::memset(&cfg, 0, sizeof(cfg));
        cfg.silence_scale = 0.2F;
        cfg.speed = request.speed;
        cfg.sid = request.speaker_id;

        // Hindi and Hinglish: espeak-ng turns the text into phonemes first (one string per sentence),
        // the engine gets them as codepoints. English goes through the lexicon as before.
        std::vector<std::int32_t> codepoints;
        std::vector<std::int32_t> lengths;
        if (request.language != "en") {
            const auto* info = Languages::find(request.language);
            const std::string_view voice_code =
                (info != nullptr && !info->espeak.empty()) ? info->espeak : std::string_view("hi");
            auto sentences = phonemizer_->to_ipa(voice_code, request.text, token);
            if (!sentences) return sentences.error();
            for (const auto& sentence : *sentences) {
                const auto cps = utf8_to_codepoints(sentence);
                if (cps.empty()) continue;
                codepoints.insert(codepoints.end(), cps.begin(), cps.end());
                lengths.push_back(static_cast<std::int32_t>(cps.size()));
            }
            if (lengths.empty()) {
                return Error{ErrorCode::ProviderUnavailable, "espeak-ng produced no phonemes for this text"};
            }
            cfg.phoneme_codepoints = codepoints.data();
            cfg.phoneme_codepoints_lens = lengths.data();
            cfg.phoneme_codepoints_num_sentences = static_cast<std::int32_t>(lengths.size());
        }

        // One generation at a time: the C API does not promise thread safety.
        const std::lock_guard lock(mutex_);
        const char* text = request.language == "en" ? request.text.c_str() : "";
        const std::unique_ptr<const SherpaOnnxGeneratedAudio, AudioDeleter> audio(
            SherpaOnnxOfflineTtsGenerateWithConfig(tts_.get(), text, &cfg, &progress_callback, &token));
        if (token.stop_requested()) {
            return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        }
        if (!audio || audio->n <= 0 || audio->sample_rate <= 0) {
            return Error{ErrorCode::ProviderUnavailable,
                         "the speech engine produced no audio for this text"};
        }
        audio::AudioClip clip;
        clip.sample_rate = audio->sample_rate;
        clip.samples.assign(audio->samples, audio->samples + audio->n);
        return clip;
    }

private:
    std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts_;
    int speakers_;
    std::shared_ptr<IPhonemizer> phonemizer_;
    std::mutex mutex_;
};

// Some packs (Ukrainian) were trained on LETTERS, not espeak phonemes: their tokens are the alphabet.
// Those get the lower-cased text itself, one sentence at a time, instead of IPA.
std::vector<std::string> letter_sentences(std::string_view text) {
    std::vector<std::int32_t> lowered;
    for (auto cp : utf8_to_codepoints(text)) {
        if (cp >= 'A' && cp <= 'Z') cp += 32;
        else if (cp >= 0x410 && cp <= 0x42F) cp += 32;
        else if (cp >= 0x400 && cp <= 0x40F) cp += 80;
        else if (cp == 0x490) cp = 0x491;
        lowered.push_back(cp);
    }
    std::vector<std::string> out;
    std::string current;
    const auto append = [&current](std::int32_t cp) {
        if (cp < 0x80) current.push_back(static_cast<char>(cp));
        else if (cp < 0x800) {
            current.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            current.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else {
            current.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            current.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            current.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    };
    for (const auto cp : lowered) {
        if (cp == '\n' || cp == '\r' || cp == '\t') {
            append(' ');
            continue;
        }
        append(cp);
        if (cp == '.' || cp == '!' || cp == '?') {
            out.push_back(current);
            current.clear();
        }
    }
    if (current.find_first_not_of(' ') != std::string::npos) out.push_back(current);
    return out;
}

// One voice pack: a single-speaker Piper (VITS) model. Text -> espeak-ng phonemes -> the model.
class PackEngine final : public ITTSEngine {
public:
    PackEngine(std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts, std::string language,
               std::shared_ptr<IPhonemizer> phonemizer, bool letters)
        : tts_(std::move(tts)), language_(std::move(language)), phonemizer_(std::move(phonemizer)), letters_(letters) {}

    [[nodiscard]] std::string_view name() const noexcept override { return "sherpa-onnx/piper-pack"; }
    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override {
        return VoiceLibrary::speech_language(language) == language_;
    }

    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override {
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        if (request.text.empty()) return Error{ErrorCode::InvalidArgument, "there is no text to speak"};
        if (!can_speak(request.language)) {
            return Error{ErrorCode::InvalidArgument, "this voice does not speak '" + request.language + "'"};
        }
        if (!(request.speed >= 0.5F && request.speed <= 2.0F)) {
            return Error{ErrorCode::InvalidArgument, "speed must be between 0.5 and 2.0"};
        }
        const auto* info = Languages::find(request.language);
        if (info == nullptr || info->espeak.empty()) {
            return Error{ErrorCode::InvalidArgument, "no phoneme rules for language '" + request.language + "'"};
        }
        std::vector<std::string> sentences;
        if (letters_) {
            sentences = letter_sentences(request.text);
        } else {
            auto ipa = phonemizer_->to_ipa(info->espeak, request.text, token);
            if (!ipa) return ipa.error();
            sentences = std::move(*ipa);
        }
        std::vector<std::int32_t> codepoints;
        std::vector<std::int32_t> lengths;
        for (const auto& sentence : sentences) {
            const auto cps = utf8_to_codepoints(sentence);
            if (cps.empty()) continue;
            codepoints.insert(codepoints.end(), cps.begin(), cps.end());
            lengths.push_back(static_cast<std::int32_t>(cps.size()));
        }
        if (lengths.empty()) return Error{ErrorCode::ProviderUnavailable, "espeak-ng produced no phonemes for this text"};

        SherpaOnnxGenerationConfig cfg;
        std::memset(&cfg, 0, sizeof(cfg));
        cfg.silence_scale = 0.2F;
        cfg.speed = request.speed;
        cfg.sid = 0;
        cfg.phoneme_codepoints = codepoints.data();
        cfg.phoneme_codepoints_lens = lengths.data();
        cfg.phoneme_codepoints_num_sentences = static_cast<std::int32_t>(lengths.size());

        const std::lock_guard lock(mutex_);
        const std::unique_ptr<const SherpaOnnxGeneratedAudio, AudioDeleter> audio(
            SherpaOnnxOfflineTtsGenerateWithConfig(tts_.get(), "", &cfg, &progress_callback, &token));
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "speech generation was cancelled"};
        if (!audio || audio->n <= 0 || audio->sample_rate <= 0) {
            return Error{ErrorCode::ProviderUnavailable, "the speech engine produced no audio for this text"};
        }
        audio::AudioClip clip;
        clip.sample_rate = audio->sample_rate;
        clip.samples.assign(audio->samples, audio->samples + audio->n);
        return clip;
    }

private:
    std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts_;
    std::string language_;
    std::shared_ptr<IPhonemizer> phonemizer_;
    bool letters_;
    std::mutex mutex_;
};

// True when tokens.txt holds an alphabet (a pack trained on letters) rather than IPA symbols.
bool tokens_are_letters(const std::filesystem::path& tokens_file) {
    std::ifstream in(tokens_file);
    std::string line;
    int letters = 0;
    while (std::getline(in, line)) {
        const auto cps = utf8_to_codepoints(line.substr(0, line.find(' ')));
        if (cps.size() == 1) {
            const Script s = script_of(static_cast<char32_t>(cps[0]));
            if (s != Script::Latin && s != Script::Other && !(cps[0] >= 0x250 && cps[0] <= 0x2FF)) ++letters;
        }
    }
    return letters >= 5;
}

Result<std::unique_ptr<ITTSEngine>> load_pack(const std::filesystem::path& dir, const std::string& language,
                                              int threads, std::shared_ptr<IPhonemizer> phonemizer) {
    namespace fs = std::filesystem;
    std::error_code ec;
    fs::path model;
    for (const auto& entry : fs::directory_iterator(dir, ec)) {
        if (entry.path().extension() == ".onnx") {
            model = entry.path();
            break;
        }
    }
    const fs::path tokens = dir / "tokens.txt";
    if (model.empty() || !fs::is_regular_file(tokens)) {
        return Error{ErrorCode::ProviderUnavailable, "voice pack " + dir.filename().string() + " has no .onnx model or tokens.txt"};
    }
    const std::string model_s = model.string();
    const std::string tokens_s = tokens.string();
    SherpaOnnxOfflineTtsConfig c;
    std::memset(&c, 0, sizeof(c));
    c.model.vits.model = model_s.c_str();
    c.model.vits.tokens = tokens_s.c_str();
    c.model.vits.noise_scale = 0.667F;
    c.model.vits.noise_scale_w = 0.8F;
    c.model.vits.length_scale = 1.0F;
    c.model.num_threads = threads;
    c.model.provider = "cpu";
    std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts(SherpaOnnxCreateOfflineTts(&c));
    if (!tts) return Error{ErrorCode::ProviderUnavailable, "sherpa-onnx could not load voice pack " + dir.filename().string()};
    return std::unique_ptr<ITTSEngine>(
        new PackEngine(std::move(tts), language, std::move(phonemizer), tokens_are_letters(tokens)));
}

// Routes each request to the model its voice belongs to. Packs load the first time they are needed
// (a pack is ~60 MB, ~1 s) so a server with 30 packs installed still starts fast.
class MultiEngine final : public ITTSEngine {
public:
    MultiEngine(std::unique_ptr<ITTSEngine> kokoro, std::filesystem::path packs_dir, int threads,
                std::shared_ptr<IPhonemizer> phonemizer)
        : kokoro_(std::move(kokoro)), packs_dir_(std::move(packs_dir)), threads_(threads), phonemizer_(std::move(phonemizer)) {
        std::error_code ec;
        if (!packs_dir_.empty() && phonemizer_ != nullptr) {
            for (const auto& v : VoiceLibrary::all()) {
                if (!is_kokoro_voice(v) && std::filesystem::is_directory(packs_dir_ / std::string(v.engine), ec)) {
                    installed_[std::string(v.engine)] = std::string(v.language);
                }
            }
        }
    }

    [[nodiscard]] std::string_view name() const noexcept override { return "sherpa-onnx (kokoro + voice packs)"; }

    [[nodiscard]] bool has_engine(std::string_view engine) const noexcept override {
        if (engine.empty() || engine == kVoiceEngine) return kokoro_ != nullptr;
        return installed_.count(std::string(engine)) != 0;
    }

    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override {
        const auto speech = VoiceLibrary::speech_language(language);
        for (const auto& v : VoiceLibrary::all()) {
            if (v.language != speech || !has_engine(v.engine)) continue;
            if (!is_kokoro_voice(v) || kokoro_->can_speak(language)) return true;
        }
        return false;
    }

    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override {
        if (request.engine.empty() || request.engine == kVoiceEngine) {
            if (kokoro_ == nullptr) return Error{ErrorCode::ProviderUnavailable, "the Kokoro speech model is not installed"};
            return kokoro_->synthesize(request, token);
        }
        if (installed_.count(request.engine) == 0) {
            return Error{ErrorCode::ProviderUnavailable, "voice pack '" + request.engine + "' is not installed (see scripts/setup-speech.ps1)"};
        }
        ITTSEngine* pack = nullptr;
        {
            const std::lock_guard lock(mutex_);
            auto it = loaded_.find(request.engine);
            if (it == loaded_.end()) {
                auto made = load_pack(packs_dir_ / request.engine, installed_.at(request.engine), threads_, phonemizer_);
                if (!made) return made.error();
                it = loaded_.emplace(request.engine, std::move(made).value()).first;
            }
            pack = it->second.get();
        }
        return pack->synthesize(request, token);
    }

private:
    std::unique_ptr<ITTSEngine> kokoro_;
    std::filesystem::path packs_dir_;
    int threads_;
    std::shared_ptr<IPhonemizer> phonemizer_;
    std::map<std::string, std::string> installed_;  // pack folder -> language
    std::map<std::string, std::unique_ptr<ITTSEngine>> loaded_;
    std::mutex mutex_;
};

}  // namespace

namespace {
Result<std::unique_ptr<ITTSEngine>> make_kokoro_engine(const SherpaTtsConfig& config);
}

Result<std::unique_ptr<ITTSEngine>> make_sherpa_tts_engine(const SherpaTtsConfig& config) {
    std::unique_ptr<ITTSEngine> kokoro;
    if (!config.model_dir.empty()) {
        auto made = make_kokoro_engine(config);
        if (!made) return made.error();
        kokoro = std::move(made).value();
    }
    if (kokoro == nullptr && config.packs_dir.empty()) {
        return Error{ErrorCode::InvalidArgument, "set PODCLASS_TTS_MODEL_DIR (Kokoro) and/or PODCLASS_VOICE_PACKS_DIR"};
    }
    return std::unique_ptr<ITTSEngine>(
        new MultiEngine(std::move(kokoro), config.packs_dir, config.num_threads, config.phonemizer));
}

namespace {
Result<std::unique_ptr<ITTSEngine>> make_kokoro_engine(const SherpaTtsConfig& config) {
    namespace fs = std::filesystem;
    const fs::path model = config.model_dir / "model.onnx";
    const fs::path voices = config.model_dir / "voices.bin";
    const fs::path tokens = config.model_dir / "tokens.txt";
    for (const auto& f : {model, voices, tokens}) {
        if (!fs::is_regular_file(f)) {
            return Error{ErrorCode::ProviderUnavailable,
                         "speech model file not found: " + f.string() +
                             " (set PODCLASS_TTS_MODEL_DIR to the unpacked kokoro folder)"};
        }
    }
    fs::path lexicon = config.lexicon;
    for (const char* name : {"lexicon-us-en.txt", "lexicon-en-us.txt"}) {  // v1.0 package / older name
        if (lexicon.empty() && fs::is_regular_file(config.model_dir / name)) lexicon = config.model_dir / name;
    }
    // sherpa-onnx 2.x no longer phonemises with espeak-ng; Kokoro needs a
    // lexicon (found by experiment, Task 5): without it every request fails.
    if (lexicon.empty()) {
        return Error{ErrorCode::ProviderUnavailable,
                     "no lexicon: lexicon-us-en.txt should be in the model folder, or set "
                     "PODCLASS_TTS_LEXICON"};
    }
    if (!fs::is_regular_file(lexicon)) {
        return Error{ErrorCode::ProviderUnavailable, "lexicon file not found: " + lexicon.string()};
    }

    // The C API takes const char*; keep the strings alive until Create returns.
    const std::string model_s = model.string();
    const std::string voices_s = voices.string();
    const std::string tokens_s = tokens.string();
    const std::string lexicon_s = lexicon.string();

    SherpaOnnxOfflineTtsConfig c;
    std::memset(&c, 0, sizeof(c));
    c.model.kokoro.model = model_s.c_str();
    c.model.kokoro.voices = voices_s.c_str();
    c.model.kokoro.tokens = tokens_s.c_str();
    c.model.kokoro.lexicon = lexicon_s.c_str();
    c.model.num_threads = config.num_threads;
    c.model.debug = 0;
    c.model.provider = "cpu";

    std::unique_ptr<const SherpaOnnxOfflineTts, TtsDeleter> tts(SherpaOnnxCreateOfflineTts(&c));
    if (!tts) {
        return Error{ErrorCode::ProviderUnavailable,
                     "sherpa-onnx could not load the model in " + config.model_dir.string()};
    }
    const int speakers = SherpaOnnxOfflineTtsNumSpeakers(tts.get());
    if (speakers != kVoiceEngineSpeakers) {
        return Error{ErrorCode::ProviderUnavailable,
                     "the speech model has " + std::to_string(speakers) + " voices but the voice library needs the " +
                         std::to_string(kVoiceEngineSpeakers) +
                         "-voice Kokoro v1.0 package (kokoro-multi-lang-v1_0). The older kokoro-en-v0_19 is no "
                         "longer supported (ADR 0007)."};
    }
    return std::unique_ptr<ITTSEngine>(new SherpaTtsEngine(std::move(tts), speakers, config.phonemizer));
}

}  // namespace

}  // namespace podclass::providers
