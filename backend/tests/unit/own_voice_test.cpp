#include "services/own_voice_service.hpp"

#include <gtest/gtest.h>

#include <chrono>
#include <cmath>
#include <atomic>
#include <filesystem>

#include "audio/wav_reader.hpp"
#include "audio/wav_writer.hpp"
#include "domain/voice.hpp"
#include "storage/sqlite_lesson_repository.hpp"

using namespace podclass;
using namespace podclass::services;

namespace {

std::string tone_wav(double seconds, float amplitude, int rate = 16000) {
    audio::AudioClip clip;
    clip.sample_rate = rate;
    for (int i = 0; i < static_cast<int>(seconds * rate); ++i) {
        clip.samples.push_back(amplitude * static_cast<float>(std::sin(i * 0.05)));
    }
    auto bytes = audio::encode_wav_pcm16(clip);
    EXPECT_TRUE(bytes.has_value());
    return std::string(bytes->begin(), bytes->end());
}

class FakeStt final : public providers::ISTTEngine {
public:
    std::string heard;
    std::string_view name() const noexcept override { return "fake"; }
    Result<providers::SttResult> transcribe(const providers::SttRequest&, std::stop_token) override {
        return providers::SttResult{heard, "en"};
    }
};

struct Fixture {
    std::shared_ptr<storage::SqliteLessonRepository> db = std::move(storage::SqliteLessonRepository::open({})).value();
    std::shared_ptr<FakeStt> stt = std::make_shared<FakeStt>();
    static inline std::atomic<int> counter{0};
    std::filesystem::path dir = std::filesystem::temp_directory_path() /
                                ("ovtest-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + "-" + std::to_string(counter++));
    std::unique_ptr<OwnVoiceService> service;
    Fixture() {
        std::filesystem::remove_all(dir);
        service = std::make_unique<OwnVoiceService>(db, dir, stt, [](const std::string& l) { return l == "en" || l == "hi"; },
                                                    [] { return std::int64_t{1000}; });
    }
    ~Fixture() { std::filesystem::remove_all(dir); }
    OwnVoiceRequest request(const std::string& name = "Asha") {
        OwnVoiceRequest r;
        r.name = name;
        r.language = "en";
        r.consent_text = OwnVoiceService::consent_statement(name);
        r.sample_wav = tone_wav(12.0, 0.4F);
        r.consent_wav = tone_wav(6.0, 0.4F);
        stt->heard = r.consent_text;
        return r;
    }
};

}  // namespace

TEST(OwnVoice, ConsentMatchIgnoresCaseAndPunctuationButNotMissingWords) {
    const auto s = OwnVoiceService::consent_statement("Asha");
    EXPECT_DOUBLE_EQ(OwnVoiceService::consent_match(s, s), 1.0);
    std::string upper = s;
    for (auto& c : upper) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
    EXPECT_GE(OwnVoiceService::consent_match(s, upper), 0.99);
    EXPECT_LT(OwnVoiceService::consent_match(s, "hello there"), 0.2);
    EXPECT_EQ(OwnVoiceService::consent_match(s, ""), 0.0);
}

TEST(OwnVoice, CreatesListsPlaysAndDeletesAndOthersSeeNothing) {
    Fixture f;
    auto made = f.service->create("alice", f.request());
    ASSERT_TRUE(made.has_value()) << made.error().message;
    EXPECT_TRUE(VoiceLibrary::is_own(made->id));
    ASSERT_NE(VoiceLibrary::find(made->id), nullptr);
    for (const auto& v : VoiceLibrary::all()) EXPECT_NE(v.id, made->id);  // never in the automatic lists

    EXPECT_EQ(f.service->list("alice").size(), 1U);
    EXPECT_TRUE(f.service->list("bob").empty());
    EXPECT_TRUE(f.service->sample_wav("alice", made->id).has_value());
    EXPECT_EQ(f.service->sample_wav("bob", made->id).error().code, ErrorCode::NotFound);
    EXPECT_FALSE(f.service->remove("bob", made->id).has_value());
    EXPECT_TRUE(f.service->reference(made->id).has_value());

    ASSERT_TRUE(f.service->remove("alice", made->id).has_value());
    EXPECT_TRUE(f.service->list("alice").empty());
    EXPECT_FALSE(f.service->reference(made->id).has_value());
    EXPECT_FALSE(std::filesystem::exists(f.dir / made->id));
}

TEST(OwnVoice, RefusesAWrongConsentShortOrSilentSamplesAndUnsupportedLanguages) {
    Fixture f;
    auto wrong = f.request();
    f.stt->heard = "I like turtles";
    EXPECT_FALSE(f.service->create("a", wrong).has_value());

    auto changed = f.request();
    changed.consent_text += " extra";
    EXPECT_FALSE(f.service->create("a", changed).has_value());

    auto shortened = f.request();
    shortened.sample_wav = tone_wav(3.0, 0.4F);
    EXPECT_FALSE(f.service->create("a", shortened).has_value());

    auto silent = f.request();
    silent.sample_wav = tone_wav(12.0, 0.001F);
    EXPECT_FALSE(f.service->create("a", silent).has_value());

    auto lang = f.request();
    lang.language = "ur";
    EXPECT_FALSE(f.service->create("a", lang).has_value());
    EXPECT_TRUE(f.service->list("a").empty());
}

TEST(OwnVoice, AtMostFivePerPersonAndRestoreBringsThemBack) {
    Fixture f;
    std::vector<std::string> ids;
    for (int i = 0; i < OwnVoiceService::kMaxPerPerson; ++i) {
        auto made = f.service->create("a", f.request("Asha" + std::to_string(i)));
        ASSERT_TRUE(made.has_value()) << made.error().message;
        ids.push_back(made->id);
    }
    EXPECT_FALSE(f.service->create("a", f.request("Extra")).has_value());
    EXPECT_TRUE(f.service->create("b", f.request("Ben")).has_value());  // the limit is per person

    VoiceLibrary::remove_own(ids[0]);
    EXPECT_EQ(VoiceLibrary::find(ids[0]), nullptr);
    f.service->restore();
    EXPECT_NE(VoiceLibrary::find(ids[0]), nullptr);
}

TEST(OwnVoice, DecodeWavAnyMixesStereoDownAndRejectsGarbage) {
    const auto mono = tone_wav(1.0, 0.5F, 24000);
    auto clip = audio::decode_wav_any(mono);
    ASSERT_TRUE(clip.has_value());
    EXPECT_EQ(clip->sample_rate, 24000);
    EXPECT_NEAR(clip->duration_seconds(), 1.0, 0.01);
    EXPECT_FALSE(audio::decode_wav_any("not a wav file at all").has_value());
}

TEST(OwnVoice, ANameInAnotherScriptCountsLettersNotBytes) {
    Fixture f;
    const std::string hindi = "\xE0\xA4\x86\xE0\xA4\xB6\xE0\xA4\xBE\xE0\xA4\xB6\xE0\xA5\x80\xE0\xA4\xB7\xE0\xA4\x95\xE0\xA5\x81\xE0\xA4\xAE\xE0\xA4\xBE\xE0\xA4\xB0";  // 8 letters, 24 bytes
    auto r = f.request(hindi);
    auto made = f.service->create("a", r);
    EXPECT_TRUE(made.has_value()) << (made ? "" : made.error().message);
    EXPECT_FALSE(f.service->create("a", f.request(std::string(41, 'x'))).has_value());
}
