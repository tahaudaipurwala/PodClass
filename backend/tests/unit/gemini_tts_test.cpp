#include <gtest/gtest.h>

#include <atomic>
#include <chrono>
#include <cstdint>
#include <thread>
#include <vector>
#include <string>

#include "domain/languages.hpp"
#include "domain/voice.hpp"
#include "providers/gemini/gemini_tts_engine.hpp"
#include "providers/routed_tts_engine.hpp"
#include "util/base64.hpp"

using namespace podclass;
using namespace podclass::providers;
using namespace podclass::providers::gemini;

namespace {

std::string pcm_bytes(std::initializer_list<std::int16_t> samples) {
    std::string out;
    for (const auto s : samples) {
        out.push_back(static_cast<char>(s & 0xFF));
        out.push_back(static_cast<char>((s >> 8) & 0xFF));
    }
    return out;
}

std::string wav_bytes(const std::string& pcm, int rate, int channels = 1) {
    const auto le32 = [](std::uint32_t v) {
        std::string s;
        for (int i = 0; i < 4; ++i) s.push_back(static_cast<char>((v >> (8 * i)) & 0xFF));
        return s;
    };
    const auto le16 = [](std::uint16_t v) {
        std::string s;
        s.push_back(static_cast<char>(v & 0xFF));
        s.push_back(static_cast<char>(v >> 8));
        return s;
    };
    return "RIFF" + le32(static_cast<std::uint32_t>(36 + pcm.size())) + "WAVEfmt " + le32(16) + le16(1) +
           le16(static_cast<std::uint16_t>(channels)) + le32(static_cast<std::uint32_t>(rate)) +
           le32(static_cast<std::uint32_t>(rate * channels * 2)) + le16(static_cast<std::uint16_t>(channels * 2)) + le16(16) +
           "data" + le32(static_cast<std::uint32_t>(pcm.size())) + pcm;
}

class FakeHttp final : public IHttpClient {
public:
    std::vector<int> statuses;
    std::vector<std::string> bodies;
    std::vector<HttpRequest> seen;
    Result<HttpResponse> send(const HttpRequest& request, std::stop_token) override {
        seen.push_back(request);
        const auto i = std::min(seen.size(), statuses.size()) - 1;
        if (statuses[i] == -1) return Error{ErrorCode::Timeout, "no response before the read timeout (test)"};
        HttpResponse r;
        r.status = statuses[i];
        r.body = bodies[i];
        return r;
    }
};

std::string interactions_answer(const std::string& wav) {
    return nlohmann::json{{"steps", nlohmann::json::array({nlohmann::json{
                               {"type", "model_output"},
                               {"content", nlohmann::json::array({nlohmann::json{{"type", "audio"},
                                                                                {"mime_type", "audio/wav"},
                                                                                {"data", util::base64_encode(wav)}}})}}})}}
        .dump();
}

GeminiTtsConfig quick_config() {
    GeminiTtsConfig c;
    c.api_key = "test-key";
    c.retry_wait = std::chrono::seconds(0);
    return c;
}

}  // namespace

TEST(Base64, DecodesWhatItEncodesAndRejectsGarbage) {
    for (const std::string& s : std::vector<std::string>{"", "a", "ab", "abc", "abcd", std::string("\0\xff\x01", 3)}) {
        std::string back;
        ASSERT_TRUE(util::base64_decode(util::base64_encode(s), back));
        EXPECT_EQ(back, s);
    }
    std::string out;
    EXPECT_FALSE(util::base64_decode("ab!d", out));
}

TEST(GeminiTts, RequestsMatchTheDocumentedShapes) {
    const auto a = build_interactions_body("gemini-3.8-flash-tts", "Hallo", "Kore");
    EXPECT_EQ(a["model"], "gemini-3.8-flash-tts");
    EXPECT_EQ(a["input"][0]["type"], "user_input");
    EXPECT_EQ(a["input"][0]["content"][0]["text"], "Hallo");
    EXPECT_EQ(a["response_format"]["type"], "audio");
    EXPECT_EQ(a["generation_config"]["speech_config"][0]["voice"], "Kore");
    const auto b = build_generate_content_body("Hallo", "Puck");
    EXPECT_EQ(b["generationConfig"]["responseModalities"][0], "AUDIO");
    EXPECT_EQ(b["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"], "Puck");
    EXPECT_EQ(gemini_voice_name(3), "Kore");
    EXPECT_EQ(gemini_voice_name(1), "Puck");
    EXPECT_EQ(gemini_voice_name(99), "Kore");
}

TEST(GeminiTts, ParsesAWavAnswer) {
    const auto clip = parse_tts_response(interactions_answer(wav_bytes(pcm_bytes({0, 16384, -16384, 32767}), 24000)));
    ASSERT_TRUE(clip.has_value());
    EXPECT_EQ(clip->sample_rate, 24000);
    ASSERT_EQ(clip->samples.size(), 4U);
    EXPECT_NEAR(clip->samples[1], 0.5F, 1e-4);
    EXPECT_NEAR(clip->samples[2], -0.5F, 1e-4);
}

TEST(GeminiTts, ParsesTheOlderInlineDataShapeWithRawPcmAndItsRate) {
    const auto body = nlohmann::json{{"candidates",
                                      nlohmann::json::array({{{"content",
                                                               {{"parts", nlohmann::json::array({{{"inlineData",
                                                                                                   {{"mimeType", "audio/L16;codec=pcm;rate=16000"},
                                                                                                    {"data", util::base64_encode(pcm_bytes({100, 200, 300}))}}}}})}}}}})}}
                          .dump();
    const auto clip = parse_tts_response(body);
    ASSERT_TRUE(clip.has_value());
    EXPECT_EQ(clip->sample_rate, 16000);
    EXPECT_EQ(clip->samples.size(), 3U);
}

TEST(GeminiTts, AveragesStereoAndRejectsOtherFormats) {
    const auto stereo = decode_pcm_or_wav(wav_bytes(pcm_bytes({16384, -16384, 8192, 8192}), 24000, 2), 24000);
    ASSERT_TRUE(stereo.has_value());
    ASSERT_EQ(stereo->samples.size(), 2U);
    EXPECT_NEAR(stereo->samples[0], 0.0F, 1e-4);
    EXPECT_NEAR(stereo->samples[1], 0.25F, 1e-4);
    EXPECT_FALSE(parse_tts_response("not json").has_value());
    EXPECT_FALSE(parse_tts_response("{\"steps\": []}").has_value());
    EXPECT_FALSE(parse_tts_response("{\"steps\":[{\"type\":\"audio\",\"data\":\"@@@\"}]}").has_value());
}

TEST(GeminiTts, SplitsLongTextAtSentenceEnds) {
    EXPECT_EQ(split_for_tts("One. Two. Three.", 9).size(), 2U);
    const auto pieces = split_for_tts(std::string(5000, 'a'), 1800);
    std::size_t total = 0;
    for (const auto& p : pieces) {
        EXPECT_LE(p.size(), 1801U);
        total += p.size();
    }
    EXPECT_EQ(total, 5000U);
    EXPECT_TRUE(split_for_tts("   ", 100).empty());
    EXPECT_EQ(split_for_tts("今日は学びます。明日も学びます。", 40).size(), 2U);
}

TEST(GeminiTts, SpeaksEveryLanguageThatHasACloudVoiceAndNoOthers) {
    GeminiTtsEngine engine(quick_config(), std::make_shared<FakeHttp>());
    for (const char* l : {"ja", "zh", "ko", "ar", "ar-eg", "bn", "ta", "te", "mn", "th", "ur", "de", "da", "en", "hinglish"}) EXPECT_TRUE(engine.can_speak(l)) << l;
    EXPECT_FALSE(engine.can_speak("xx"));
    EXPECT_TRUE(engine.has_engine("gemini-tts"));
    EXPECT_FALSE(engine.has_engine("vits-piper-de_DE-thorsten-medium"));
}

TEST(GeminiTts, SynthesizesThroughTheInteractionsEndpointWithTheKeyInAHeader) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {200};
    http->bodies = {interactions_answer(wav_bytes(pcm_bytes({1, 2, 3}), 24000))};
    GeminiTtsEngine engine(quick_config(), http);
    TtsRequest r;
    r.text = "こんにちは。";
    r.language = "ja";
    r.engine = "gemini-tts";
    r.speaker_id = 3;
    const auto clip = engine.synthesize(r, std::stop_token{});
    ASSERT_TRUE(clip.has_value());
    ASSERT_EQ(http->seen.size(), 1U);
    EXPECT_NE(http->seen[0].url.find("/interactions"), std::string::npos);
    EXPECT_EQ(http->seen[0].url.find("test-key"), std::string::npos);  // never in the URL
    bool header = false;
    for (const auto& [k, v] : http->seen[0].headers) header = header || (k == "x-goog-api-key" && v == "test-key");
    EXPECT_TRUE(header);
    EXPECT_NE(http->seen[0].body.find("Kore"), std::string::npos);
}

TEST(GeminiTts, FallsBackToGenerateContentWhenInteractionsIsMissing) {
    auto http = std::make_shared<FakeHttp>();
    const auto legacy = nlohmann::json{{"candidates", nlohmann::json::array({{{"content", {{"parts", nlohmann::json::array({{{"inlineData", {{"mimeType", "audio/L16;rate=24000"}, {"data", util::base64_encode(pcm_bytes({5, 6}))}}}}})}}}}})}}.dump();
    http->statuses = {404, 200};
    http->bodies = {R"({"error":{"code":404,"message":"not found","status":"NOT_FOUND"}})", legacy};
    GeminiTtsEngine engine(quick_config(), http);
    TtsRequest r;
    r.text = "你好。";
    r.language = "zh";
    r.engine = "gemini-tts";
    ASSERT_TRUE(engine.synthesize(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 2U);
    EXPECT_NE(http->seen[1].url.find(":generateContent"), std::string::npos);
    EXPECT_NE(http->seen[1].url.find("gemini-3.1-flash-tts-preview"), std::string::npos);
}

TEST(GeminiTts, ErrorsAreSpecificAndRateLimitsAreRetried) {
    {
        auto http = std::make_shared<FakeHttp>();
        http->statuses = {401};
        http->bodies = {R"({"error":{"code":401,"message":"API keys are not supported","status":"UNAUTHENTICATED"}})"};
        GeminiTtsEngine engine(quick_config(), http);
        TtsRequest r;
        r.text = "x.";
        r.language = "ko";
        const auto e = engine.synthesize(r, std::stop_token{});
        ASSERT_FALSE(e.has_value());
        EXPECT_NE(e.error().message.find("rejected the Gemini key"), std::string::npos);
        EXPECT_NE(e.error().message.find("UNAUTHENTICATED"), std::string::npos);
        EXPECT_EQ(e.error().message.find("test-key"), std::string::npos);
    }
    {
        auto http = std::make_shared<FakeHttp>();
        http->statuses = {429, 429, 200};
        http->bodies = {"{}", "{}", interactions_answer(wav_bytes(pcm_bytes({1, 2}), 24000))};
        GeminiTtsEngine engine(quick_config(), http);
        TtsRequest r;
        r.text = "x.";
        r.language = "ko";
        EXPECT_TRUE(engine.synthesize(r, std::stop_token{}).has_value());
        EXPECT_EQ(http->seen.size(), 3U);
    }
    {
        auto http = std::make_shared<FakeHttp>();
        http->statuses = {429};
        http->bodies = {"{}"};
        GeminiTtsEngine engine(quick_config(), http);
        TtsRequest r;
        r.text = "x.";
        r.language = "ko";
        const auto e = engine.synthesize(r, std::stop_token{});
        ASSERT_FALSE(e.has_value());
        EXPECT_EQ(e.error().code, ErrorCode::RateLimited);
    }
}

namespace {
// Counts how many requests are in flight at once; the first request answers 429.
class CountingHttp final : public IHttpClient {
public:
    std::atomic<int> now{0};
    std::atomic<int> peak{0};
    std::atomic<int> calls{0};
    Result<HttpResponse> send(const HttpRequest&, std::stop_token) override {
        const int n = ++now;
        int p = peak.load();
        while (n > p && !peak.compare_exchange_weak(p, n)) {
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        --now;
        HttpResponse r;
        if (calls.fetch_add(1) == 0) {
            r.status = 429;
            r.body = "{}";
        } else {
            r.status = 200;
            r.body = interactions_answer(wav_bytes(pcm_bytes({1, 2}), 24000));
        }
        return r;
    }
};
}  // namespace

TEST(GeminiTts, ADailyQuotaFailsAtOnceWithAClearReason) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {429};
    http->bodies = {R"({"error":{"message":"Quota exceeded for metric ... PerDay limit: 0"}})"};
    GeminiTtsEngine engine(quick_config(), http);
    TtsRequest r;
    r.text = "x.";
    r.language = "ko";
    auto out = engine.synthesize(r, std::stop_token{});
    ASSERT_FALSE(out.has_value());
    EXPECT_NE(out.error().message.find("daily"), std::string::npos);
    EXPECT_EQ(http->seen.size(), 3U);  // each voice model tried once, none retried
}

TEST(GeminiTts, WhenOneModelsDailyQuotaIsUsedTheNextModelSpeaks) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {429, 200};
    http->bodies = {R"X({"error":{"message":"Rate limit exceeded for model x (limit: 10 requests per day on Free Tier)"}})X",
                    interactions_answer(wav_bytes(pcm_bytes({1, 2}), 24000))};
    GeminiTtsEngine engine(quick_config(), http);
    TtsRequest r;
    r.text = "x.";
    r.language = "en";
    auto out = engine.synthesize(r, std::stop_token{});
    ASSERT_TRUE(out.has_value());
    ASSERT_EQ(http->seen.size(), 2U);
    EXPECT_NE(http->seen[1].url.find("gemini-3.1-flash-tts-preview"), std::string::npos);
    // the used-up model is not asked again for the next piece
    EXPECT_TRUE(engine.synthesize(r, std::stop_token{}).has_value());
    EXPECT_NE(http->seen[2].url.find("gemini-3.1-flash-tts-preview"), std::string::npos);
}

TEST(GeminiTts, ManyAtOnceStayUnderTheLimitAndSurviveARateLimit) {
    auto http = std::make_shared<CountingHttp>();
    auto cfg = quick_config();
    cfg.max_concurrent = 2;
    GeminiTtsEngine engine(cfg, http);
    std::vector<std::thread> threads;
    std::atomic<int> good{0};
    for (int i = 0; i < 8; ++i) {
        threads.emplace_back([&] {
            TtsRequest r;
            r.text = "x.";
            r.language = "ko";
            if (engine.synthesize(r, std::stop_token{}).has_value()) ++good;
        });
    }
    for (auto& t : threads) t.join();
    EXPECT_EQ(good.load(), 8);       // the 429 was retried, nobody gave up
    EXPECT_LE(http->peak.load(), 2);  // never more than the limit at once
}

namespace {
class Named final : public ITTSEngine {
public:
    Named(std::string model, std::string language) : model_(std::move(model)), language_(std::move(language)) {}
    std::string_view name() const noexcept override { return "named"; }
    bool can_speak(std::string_view l) const noexcept override { return l == language_; }
    bool has_engine(std::string_view e) const noexcept override { return e == model_; }
    Result<audio::AudioClip> synthesize(const TtsRequest&, std::stop_token) override {
        audio::AudioClip c;
        c.sample_rate = static_cast<int>(model_.size());  // lets the test see who answered
        c.samples = {0.0F};
        return c;
    }

private:
    std::string model_, language_;
};
}  // namespace

namespace {
class Cloudish final : public ITTSEngine {
public:
    std::string_view name() const noexcept override { return "cloudish"; }
    bool can_speak(std::string_view l) const noexcept override { return l != "xx"; }
    bool is_fallback() const noexcept override { return true; }
    bool has_engine(std::string_view e) const noexcept override { return e == "gemini-tts"; }
    Result<audio::AudioClip> synthesize(const TtsRequest& r, std::stop_token) override {
        audio::AudioClip c;
        c.sample_rate = 100 + r.speaker_id;  // lets the test see which voice was asked for
        c.samples = {0.0F};
        return c;
    }
};
}  // namespace

TEST(RoutedTts, AMissingLocalVoiceIsSpokenByTheCloudFallbackWithDifferentVoicesPerPerson) {
    RoutedTtsEngine routed({std::make_shared<Named>("local", "en"), std::make_shared<Cloudish>()});
    EXPECT_TRUE(routed.has_engine("vits-piper-da_DK-talesyntese-medium"));
    EXPECT_TRUE(routed.can_speak("da"));
    TtsRequest a;
    a.text = "Hej";
    a.language = "da";
    a.engine = "vits-piper-da_DK-talesyntese-medium";
    a.voice_id = "da-sam";
    const auto one = routed.synthesize(a, std::stop_token{});
    ASSERT_TRUE(one.has_value());
    EXPECT_GE(one->sample_rate, 100);
    TtsRequest b = a;
    b.language = "de";
    b.engine = "vits-piper-de_DE-kerstin-low";
    b.voice_id = "de-kim";
    TtsRequest c = b;
    c.voice_id = "de-sam";
    c.engine = "vits-piper-de_DE-thorsten-medium";
    EXPECT_NE(routed.synthesize(b, std::stop_token{})->sample_rate, routed.synthesize(c, std::stop_token{})->sample_rate);
}

TEST(RoutedTts, SendsEachVoiceToTheEngineThatServesItsModel) {
    RoutedTtsEngine routed({std::make_shared<Named>("local", "de"), std::make_shared<Named>("cloud-x", "ja")});
    EXPECT_TRUE(routed.can_speak("de"));
    EXPECT_TRUE(routed.can_speak("ja"));
    EXPECT_FALSE(routed.can_speak("ko"));
    TtsRequest r;
    r.text = "x";
    r.engine = "cloud-x";
    EXPECT_EQ(routed.synthesize(r, std::stop_token{})->sample_rate, 7);
    r.engine = "local";
    EXPECT_EQ(routed.synthesize(r, std::stop_token{})->sample_rate, 5);
    r.engine = "nobody";
    EXPECT_FALSE(routed.synthesize(r, std::stop_token{}).has_value());
}

// ---- Gemini LLM provider: overload handling -------------------------------------------------
#include "providers/gemini/gemini_provider.hpp"

namespace {
podclass::providers::gemini::GeminiConfig llm_config() {
    podclass::providers::gemini::GeminiConfig c;
    c.api_key = "k";
    c.fallback_models = {"backup-model"};
    c.retry_waits = {std::chrono::milliseconds(0), std::chrono::milliseconds(0)};
    return c;
}
const char* kOk = R"({"candidates":[{"content":{"parts":[{"text":"hi"}]},"finishReason":"STOP"}]})";
const char* kBusy = R"({"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}})";
}  // namespace

TEST(GeminiLlm, RetriesAnOverloadedModelThenSucceeds) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {503, 503, 200};
    http->bodies = {kBusy, kBusy, kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    const auto out = p.complete(r, std::stop_token{});
    ASSERT_TRUE(out.has_value());
    EXPECT_EQ(http->seen.size(), 3U);
    EXPECT_EQ(http->seen[2].url.find("backup-model"), std::string::npos);
}

TEST(GeminiLlm, FallsBackToAnotherModelWhenTheFirstStaysBusy) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {503, 503, 503, 200};
    http->bodies = {kBusy, kBusy, kBusy, kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 4U);
    EXPECT_NE(http->seen[3].url.find("backup-model"), std::string::npos);
}

TEST(GeminiLlm, AsksForLowThinkingAndDropsItWhenRejected) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {400, 400, 200};
    http->bodies = {R"({"error":{"message":"Unknown name thinkingLevel"}})", R"({"error":{"message":"Unknown name thinkingLevel"}})", kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 3U);
    EXPECT_NE(http->seen[0].body.find("\"minimal\""), std::string::npos);
    EXPECT_NE(http->seen[1].body.find("\"low\""), std::string::npos);
    EXPECT_EQ(http->seen[2].body.find("thinking"), std::string::npos);
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());  // remembered: not asked again
    EXPECT_EQ(http->seen[3].body.find("thinking"), std::string::npos);
}

TEST(GeminiLlm, ABadKeyIsNotRetried) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {403};
    http->bodies = {R"({"error":{"code":403,"message":"no","status":"PERMISSION_DENIED"}})"};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    EXPECT_FALSE(p.complete(r, std::stop_token{}).has_value());
    EXPECT_EQ(http->seen.size(), 1U);
}

TEST(GeminiLlm, AWrongMainModelNameFallsThroughToTheNextModel) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {404, 200};
    http->bodies = {R"({"error":{"code":404,"message":"model not found","status":"NOT_FOUND"}})", kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 2U);
    EXPECT_NE(http->seen[1].url.find("backup-model"), std::string::npos);
}

// ---- Gemini speech-to-text --------------------------------------------------------------------
#include "providers/gemini/gemini_stt_engine.hpp"

namespace {
podclass::providers::gemini::GeminiSttConfig stt_config() {
    podclass::providers::gemini::GeminiSttConfig c;
    c.api_key = "k";
    c.models = {"m1", "m2"};
    c.retry_waits = {std::chrono::milliseconds(0)};
    return c;
}
podclass::providers::SttRequest one_second() {
    podclass::providers::SttRequest r;
    r.audio.sample_rate = 16000;
    r.audio.samples.assign(16000, 0.1F);
    r.language = "ja";
    return r;
}
}  // namespace

TEST(GeminiStt, BuildsTheRequestWithInlineAudioAndParsesTheTranscript) {
    const auto body = podclass::providers::gemini::build_stt_body("QUJD", "Japanese");
    EXPECT_EQ(body["contents"][0]["parts"][1]["inline_data"]["mime_type"], "audio/wav");
    EXPECT_EQ(body["contents"][0]["parts"][1]["inline_data"]["data"], "QUJD");
    EXPECT_NE(body["contents"][0]["parts"][0]["text"].get<std::string>().find("Japanese"), std::string::npos);
    const auto t = podclass::providers::gemini::parse_stt_response(kOk);
    ASSERT_TRUE(t.has_value());
    EXPECT_EQ(*t, "hi");
    EXPECT_FALSE(podclass::providers::gemini::parse_stt_response("{}").has_value());
    EXPECT_FALSE(podclass::providers::gemini::parse_stt_response("garbage").has_value());
}

TEST(GeminiStt, TranscribesRetriesAndNeverPutsTheKeyInTheUrl) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {503, 200};
    http->bodies = {kBusy, R"({"candidates":[{"content":{"parts":[{"text":"  konnichiwa \n"}]}}]})"};
    podclass::providers::gemini::GeminiSttEngine e(stt_config(), http);
    const auto r = e.transcribe(one_second(), std::stop_token{});
    ASSERT_TRUE(r.has_value());
    EXPECT_EQ(r->text, "konnichiwa");
    EXPECT_EQ(http->seen.size(), 2U);
    EXPECT_EQ(http->seen[0].url.find("key"), std::string::npos);
    EXPECT_TRUE(e.can_hear("ja"));
    EXPECT_FALSE(e.can_hear("xx"));
}

TEST(GeminiStt, UsesTheNextModelAndExplainsARejectedKey) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {500, 500, 200};  // m1 twice (one retry), then m2
    http->bodies = {"{}", "{}", R"({"candidates":[{"content":{"parts":[{"text":"ok"}]}}]})"};
    podclass::providers::gemini::GeminiSttEngine e(stt_config(), http);
    ASSERT_TRUE(e.transcribe(one_second(), std::stop_token{}).has_value());
    EXPECT_NE(http->seen[2].url.find("m2"), std::string::npos);
    auto bad = std::make_shared<FakeHttp>();
    bad->statuses = {403};
    bad->bodies = {"{}"};
    podclass::providers::gemini::GeminiSttEngine e2(stt_config(), bad);
    const auto r = e2.transcribe(one_second(), std::stop_token{});
    ASSERT_FALSE(r.has_value());
    EXPECT_NE(r.error().message.find("did not accept"), std::string::npos);
}

TEST(GeminiLlm, StopsWaitingAfterTheTotalBudget) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {503};
    http->bodies = {R"({"error":{"message":"busy"}})"};
    auto cfg = llm_config();
    cfg.total_budget = std::chrono::seconds(0);
    podclass::providers::gemini::GeminiProvider p(cfg, http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    auto out = p.complete(r, std::stop_token{});
    ASSERT_FALSE(out.has_value());
    EXPECT_EQ(out.error().code, podclass::ErrorCode::Timeout);
    EXPECT_TRUE(http->seen.empty());
}

TEST(GeminiLlm, ACutOffAnswerIsAskedAgainWithMoreRoom) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {200, 200};
    http->bodies = {R"({"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"{"}]}}]})", kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    r.max_output_tokens = 1024;
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 2U);
    EXPECT_NE(http->seen[0].body.find("\"maxOutputTokens\":1024"), std::string::npos);
    EXPECT_NE(http->seen[1].body.find("\"maxOutputTokens\":2048"), std::string::npos);
}

TEST(GeminiLlm, ATimeoutWithASchemaIsRetriedWithoutTheSchema) {
    auto http = std::make_shared<FakeHttp>();
    http->statuses = {-1, 200};
    http->bodies = {"", kOk};
    podclass::providers::gemini::GeminiProvider p(llm_config(), http);
    podclass::providers::LlmRequest r;
    r.user_content = "x";
    r.response_schema = nlohmann::json{{"type", "object"}};
    ASSERT_TRUE(p.complete(r, std::stop_token{}).has_value());
    ASSERT_EQ(http->seen.size(), 2U);
    EXPECT_NE(http->seen[0].body.find("responseJsonSchema"), std::string::npos);
    EXPECT_EQ(http->seen[1].body.find("responseJsonSchema"), std::string::npos);
    EXPECT_NE(http->seen[1].body.find("application/json"), std::string::npos);  // still asks for JSON
}
