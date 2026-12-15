// Phase 11: deterministic mutation fuzzing of everything that parses bytes we do not control.
// Each case starts from a VALID sample and damages it (bit flips, truncation, inserted junk, extreme numbers in
// the header area, repeated chunks). The pass condition is simply: no crash, no hang, no sanitizer report, and the
// documented promises hold for whatever is accepted. Same seed every run, so a failure can be reproduced.
#include <gtest/gtest.h>

#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <random>
#include <string>

#include "audio/wav_reader.hpp"
#include "audio/wav_writer.hpp"
#include "fakes/sample_image.hpp"
#include "services/answer_prompt.hpp"
#include "services/image_sanitizer.hpp"
#include "services/lesson_validator.hpp"

namespace {

using namespace podclass;

// 4000 rounds per target by default (about 2 s). PODCLASS_FUZZ_ROUNDS=200000 runs a long hunt.
int rounds() {
    static const int value = [] {
        int n = 0;
#ifdef _WIN32
        char* env = nullptr;
        std::size_t len = 0;
        if (_dupenv_s(&env, &len, "PODCLASS_FUZZ_ROUNDS") == 0 && env != nullptr) {
            n = std::atoi(env);
            std::free(env);
        }
#else
        const char* env = std::getenv("PODCLASS_FUZZ_ROUNDS");  // NOLINT(concurrency-mt-unsafe)
        n = env != nullptr ? std::atoi(env) : 0;
#endif
        return n > 0 ? n : 4000;
    }();
    return value;
}

std::string mutate(const std::string& original, std::mt19937& rng) {
    std::string s = original;
    const auto pick = [&](std::size_t n) { return n == 0 ? std::size_t{0} : static_cast<std::size_t>(rng() % n); };
    const int edits = 1 + static_cast<int>(rng() % 4);
    for (int e = 0; e < edits; ++e) {
        switch (rng() % 7) {
            case 0:  // flip a bit
                if (!s.empty()) s[pick(s.size())] = static_cast<char>(s[pick(s.size())] ^ (1 << (rng() % 8)));
                break;
            case 1:  // random byte
                if (!s.empty()) s[pick(s.size())] = static_cast<char>(rng() & 0xFFU);
                break;
            case 2:  // truncate
                s.resize(pick(s.size() + 1));
                break;
            case 3: {  // insert junk
                std::string junk(1 + rng() % 64, '\0');
                for (auto& c : junk) c = static_cast<char>(rng() & 0xFFU);
                s.insert(pick(s.size() + 1), junk);
                break;
            }
            case 4: {  // extreme 32-bit number near the front (sizes, chunk lengths, dimensions)
                static const std::uint32_t kExtreme[] = {0U, 1U, 0x7FFFFFFFU, 0x80000000U, 0xFFFFFFFFU, 0xFFFFU, 0x10000U};
                const auto v = kExtreme[rng() % 7];
                const auto at = pick(std::min<std::size_t>(s.size(), 64));
                for (int i = 0; i < 4 && at + static_cast<std::size_t>(i) < s.size(); ++i)
                    s[at + static_cast<std::size_t>(i)] = static_cast<char>((v >> (8 * i)) & 0xFFU);
                break;
            }
            case 5: {  // repeat a chunk
                if (s.size() > 8) {
                    const auto from = pick(s.size() - 4);
                    const auto len = 1 + pick(std::min<std::size_t>(64, s.size() - from));
                    s.insert(pick(s.size() + 1), s.substr(from, len));
                }
                break;
            }
            default:  // delete a range
                if (s.size() > 4) {
                    const auto from = pick(s.size() - 1);
                    s.erase(from, 1 + pick(std::min<std::size_t>(32, s.size() - from)));
                }
        }
    }
    return s;
}

TEST(Fuzz, ImageSanitizerNeverCrashesAndKeepsItsPromises) {
    std::mt19937 rng(20261214);
    const std::string seeds[] = {podclass::testing::jpeg(64, 48, true), podclass::testing::png(64, 48, true),
                                 podclass::testing::jpeg(640, 480, true, "TRAILING-SECRET"), podclass::testing::png(32, 32, true, "xx")};
    int accepted = 0;
    for (int i = 0; i < rounds(); ++i) {
        const std::string input = mutate(seeds[static_cast<std::size_t>(i) % 4], rng);
        const auto r = services::sanitize_image(input);
        if (!r) continue;
        ++accepted;
        EXPECT_LE(r->bytes.size(), input.size());
        EXPECT_GE(r->width, 16U);
        EXPECT_LE(r->width, 10000U);
        EXPECT_GE(r->height, 16U);
        EXPECT_LE(r->height, 10000U);
        EXPECT_GE(r->exif_orientation, 1);
        EXPECT_LE(r->exif_orientation, 8);
        // Nothing may survive after the picture's own end marker. (Bytes the fuzzer pasted INTO the compressed
        // picture data are part of the picture and cannot be told apart without decoding it.)
        if (r->format == services::ImageFormat::Jpeg) {
            ASSERT_GE(r->bytes.size(), 2U);
            EXPECT_EQ(r->bytes.substr(r->bytes.size() - 2), std::string("\xFF\xD9", 2)) << "round " << i;
        } else {
            ASSERT_GE(r->bytes.size(), 12U);
            EXPECT_EQ(r->bytes.substr(r->bytes.size() - 8, 4), "IEND") << "round " << i;
        }
        const auto again = services::sanitize_image(r->bytes);  // output must itself be acceptable, and stable
        ASSERT_TRUE(again) << "round " << i;
        EXPECT_EQ(again->bytes, r->bytes);
    }
    RecordProperty("accepted", accepted);
    EXPECT_GT(accepted, 0);
    EXPECT_LT(accepted, rounds());
}

TEST(Fuzz, PureNoiseAndTinyInputsAreRefused) {
    std::mt19937 rng(7);
    for (int i = 0; i < 2000; ++i) {
        std::string noise(rng() % 300, '\0');
        for (auto& c : noise) c = static_cast<char>(rng() & 0xFFU);
        EXPECT_FALSE(services::sanitize_image(noise));
        EXPECT_FALSE(audio::decode_speech_wav(noise));
    }
    EXPECT_FALSE(services::sanitize_image(std::string("\xFF\xD8", 2)));
    EXPECT_FALSE(services::sanitize_image(std::string("\x89PNG\r\n\x1a\n", 8)));
}

TEST(Fuzz, SpeechWavNeverCrashesAndStaysWithinTheLimit) {
    std::mt19937 rng(424242);
    audio::AudioClip clip;
    clip.sample_rate = 16000;
    for (int i = 0; i < 1600; ++i) clip.samples.push_back(0.4F * std::sin(static_cast<float>(i) * 0.07F));
    const auto bytes = audio::encode_wav_pcm16(clip).value();
    const std::string seed(bytes.begin(), bytes.end());
    for (int i = 0; i < rounds(); ++i) {
        const std::string input = mutate(seed, rng);
        const auto r = audio::decode_speech_wav(input, 2.0);
        if (!r) continue;
        EXPECT_LE(static_cast<double>(r->samples.size()), 2.0 * static_cast<double>(r->sample_rate) + 1.0);
        for (const float v : r->samples) {
            ASSERT_TRUE(std::isfinite(v));
            ASSERT_LE(std::fabs(v), 1.0001F);
        }
    }
}

TEST(Fuzz, ModelOutputParsersNeverCrash) {
    std::mt19937 rng(99);
    const std::string lesson = R"({"title":"T","language":"en","level":"school","segments":[
      {"kind":"introduction","display_text":"d","spoken_text":"We begin the lesson today."},
      {"kind":"equation_walkthrough","display_text":"$$F = m a$$","spoken_text":"Force equals mass times acceleration."},
      {"kind":"worked_example","display_text":"$$F = 6$$","spoken_text":"Two kilograms need six newtons."},
      {"kind":"recap","display_text":"d","spoken_text":"That was the lesson."}]})";
    const std::string answer = R"({"display_text":"Because $$F=ma$$","spoken_text":"Because force equals mass times acceleration."})";
    int lessons_ok = 0;
    for (int i = 0; i < rounds(); ++i) {
        if (services::parse_lesson(mutate(lesson, rng))) ++lessons_ok;
        (void)services::parse_answer(mutate(answer, rng));
    }
    RecordProperty("lessons_still_valid", lessons_ok);
}

}  // namespace
