// Phase 11 edge cases: text the real world sends that tidy test data never does.
// Emoji, combining marks, mixed scripts, invalid UTF-8, huge input, malformed LaTeX.
#include <gtest/gtest.h>

#include <nlohmann/json.hpp>
#include <string>
#include <string_view>

#include "api/api_types.hpp"
#include "providers/phonemizer.hpp"
#include "services/language_check.hpp"
#include "services/lesson_validator.hpp"
#include "util/text.hpp"

namespace {

namespace text = podclass::text;
using nlohmann::json;
using podclass::services::count_scripts;
using podclass::services::find_lesson_problems;
using podclass::services::parse_lesson;
using podclass::services::spoken_text_fits_language;

const std::string kEmoji = "\xF0\x9F\x98\x80";                                  // U+1F600
const std::string kFamily = "\xF0\x9F\x91\xA8\xE2\x80\x8D\xF0\x9F\x91\xA9";     // man ZWJ woman
const std::string kFlag = "\xF0\x9F\x87\xAE\xF0\x9F\x87\xB3";                   // regional indicators IN
const std::string kHindi = "\xE0\xA4\xB5\xE0\xA4\xB2 \xE0\xA4\x95\xE0\xA5\x8B \xE0\xA4\xB8\xE0\xA4\xAE\xE0\xA4\x9D\xE0\xA4\xA4\xE0\xA5\x87 \xE0\xA4\xB9\xE0\xA5\x88\xE0\xA4\x82\xE0\xA5\xA4";

json base_lesson() {
    return json::parse(R"({"title":"T","language":"en","level":"undergraduate","segments":[
      {"kind":"introduction","display_text":"d","spoken_text":"We begin the lesson today."},
      {"kind":"equation_walkthrough","display_text":"$$F = m a$$","spoken_text":"Force equals mass times acceleration."},
      {"kind":"worked_example","display_text":"$$F = 6$$","spoken_text":"Two kilograms at three metres per second squared needs six newtons."},
      {"kind":"recap","display_text":"d","spoken_text":"That was the lesson, thank you."}]})");
}

json lesson_json(const std::string& spoken, const std::string& display) {
    json j = base_lesson();
    j["segments"][0]["spoken_text"] = spoken;
    j["segments"][0]["display_text"] = display;
    return j;
}

TEST(EdgeSplit, EmojiAreKeptWholeAndDoNotBreakSentences) {
    const std::string s = "Great job " + kEmoji + "! Next " + kFamily + " step. " + kFlag;
    const auto parts = text::split_sentences(s);
    ASSERT_EQ(parts.size(), 3U);
    EXPECT_EQ(parts[0], "Great job " + kEmoji + "!");
    EXPECT_EQ(parts[1], "Next " + kFamily + " step.");
    EXPECT_EQ(parts[2], kFlag);
}

TEST(EdgeSplit, TextWithOnlyEmojiIsOneSentence) {
    const std::string only = kEmoji + kEmoji;
    const auto parts = text::split_sentences(only);
    ASSERT_EQ(parts.size(), 1U);
    EXPECT_EQ(parts[0], kEmoji + kEmoji);
}

TEST(EdgeSplit, MixedEnglishAndHindiSplitsOnBothTerminators) {
    const std::string mixed = "Newton said this. " + kHindi + " Then we continue?";
    const auto parts = text::split_sentences(mixed);
    ASSERT_EQ(parts.size(), 3U);
    EXPECT_EQ(parts[0], "Newton said this.");
    EXPECT_EQ(parts[2], "Then we continue?");
}

TEST(EdgeSplit, InvalidUtf8NeverCrashesAndLosesNoBytes) {
    const std::string bad = std::string("ok. \xC3(\xFF\xFE. ") + "\xE0\xA4 end.";  // stray and truncated bytes
    const auto parts = text::split_sentences(bad);
    std::size_t total = 0;
    for (const auto p : parts) total += p.size();
    EXPECT_GE(parts.size(), 2U);
    EXPECT_LE(total, bad.size());
    EXPECT_GE(total + 8, bad.size());  // only whitespace between sentences may disappear
}

TEST(EdgeSplit, HugeTextWithoutPunctuationIsHandledInOneLinearPass) {
    const std::string big(2'000'000, 'a');
    const auto parts = text::split_sentences(big);
    ASSERT_EQ(parts.size(), 1U);
    EXPECT_EQ(parts[0].size(), big.size());
}

TEST(EdgeSplit, HugeTextOfManySentences) {
    std::string big;
    for (int i = 0; i < 100'000; ++i) big += "Word. ";
    EXPECT_EQ(text::split_sentences(big).size(), 100'000U);
}

TEST(EdgeSplit, EmptyAndWhitespaceOnly) {
    EXPECT_TRUE(text::split_sentences("").empty());
    EXPECT_TRUE(text::split_sentences(" \t\r\n  ").empty());
    EXPECT_TRUE(text::split_sentences("...").size() <= 1U);
}

TEST(EdgeScripts, EmojiCountAsNeitherScript) {
    const auto c = count_scripts(kEmoji + kFamily + kFlag + "\xE2\x9D\xA4\xEF\xB8\x8F");
    EXPECT_EQ(c.latin, 0U);
    EXPECT_EQ(c.devanagari, 0U);
}

TEST(EdgeScripts, MixedScriptsAreCountedSeparately) {
    const auto c = count_scripts("Force " + kHindi + " momentum");
    EXPECT_EQ(c.latin, 13U);  // F-o-r-c-e + m-o-m-e-n-t-u-m
    EXPECT_GT(c.devanagari, 8U);
}

TEST(EdgeScripts, HindiLessonWithEmojiOnlyStillFitsHindi) {
    const std::string spoken = kHindi + kHindi + kHindi + " " + kEmoji;
    EXPECT_TRUE(spoken_text_fits_language(spoken, "hi"));
    EXPECT_FALSE(spoken_text_fits_language("This is plainly English text only, nothing else here.", "hi"));
}

TEST(EdgeScripts, ShortTextIsNeverFalselyRejected) {
    EXPECT_TRUE(spoken_text_fits_language("OK", "hi"));
    EXPECT_TRUE(spoken_text_fits_language(kEmoji, "en"));
    EXPECT_TRUE(spoken_text_fits_language("", "hi"));
}

TEST(EdgeCodepoints, EmojiBecomeSingleCodepoints) {
    const auto cps = podclass::providers::utf8_to_codepoints(kEmoji + "a");
    ASSERT_EQ(cps.size(), 2U);
    EXPECT_EQ(cps[0], 0x1F600);
}

TEST(EdgeCodepoints, InvalidSequencesDoNotCrashOrOverrun) {
    using podclass::providers::utf8_to_codepoints;
    EXPECT_NO_THROW(static_cast<void>(utf8_to_codepoints(std::string("\xF0\x9F"))));            // truncated
    EXPECT_NO_THROW(static_cast<void>(utf8_to_codepoints(std::string("\xC0\x80\xED\xA0\x80"))));  // overlong, surrogate
    EXPECT_NO_THROW(static_cast<void>(utf8_to_codepoints(std::string("\xF5\x80\x80\x80\xFF"))));  // above U+10FFFF
    for (const auto cp : utf8_to_codepoints(std::string("a\xFF\xC3\xA9\xF0"))) {
        EXPECT_TRUE(cp >= 0 && cp <= 0x10FFFF);
    }
}

TEST(EdgeLesson, EmojiInSegmentsRoundTrip) {
    const auto j = lesson_json("Well done " + kEmoji + " " + kFamily + " now.", "Done " + kEmoji);
    for (const auto& p : find_lesson_problems(j)) ADD_FAILURE() << p;
    const auto lesson = parse_lesson(j.dump());
    ASSERT_TRUE(lesson) << lesson.error().message;
    EXPECT_EQ(lesson->segments[0].spoken_text, "Well done " + kEmoji + " " + kFamily + " now.");
}

TEST(EdgeLesson, MalformedLatexInDisplayTextIsDataNotACrash) {
    for (const std::string tex : {"$$\\frac{1}{", "$$\\left( x", "\\\\\\\\\\", "$$ } { $$", "\\begin{align}", "$$$$$$"}) {
        const auto j = lesson_json("Here is the formula in words today.", tex);
        EXPECT_NO_THROW({
            const auto problems = find_lesson_problems(j);
            const auto lesson = parse_lesson(j.dump());
            (void)problems;
            (void)lesson;
        }) << tex;
    }
}

TEST(EdgeLesson, VeryLongSegmentIsReportedNotAccepted) {
    const auto j = lesson_json(std::string(500'000, 'x'), "d");
    EXPECT_FALSE(find_lesson_problems(j).empty());
}

TEST(EdgeLesson, DeeplyNestedJsonFromAModelIsRejectedCleanly) {
    const std::string deep = std::string(100'000, '[') + std::string(100'000, ']');
    const auto lesson = parse_lesson(deep);
    EXPECT_FALSE(lesson);
}

TEST(EdgeLesson, TruncatedAndEmptyModelOutput) {
    EXPECT_FALSE(parse_lesson(""));
    EXPECT_FALSE(parse_lesson("{\"title\":\"T\",\"segments\":[{\"kind\":"));
    EXPECT_FALSE(parse_lesson("null"));
    EXPECT_FALSE(parse_lesson(std::string("{\"title\":\"\xFF\"}")));
}

TEST(EdgeApi, InvalidUtf8InAResponseNeverThrows) {
    EXPECT_NO_THROW({
        const auto r = podclass::api::json_response(200, {{"text", std::string("bad \xC3( bytes")}});
        EXPECT_FALSE(r.body.empty());
    });
}

}  // namespace

TEST(LanguageCheckTechnical, AHindiLessonFullOfEnglishTermsStillCounts) {
    // About 40% Devanagari: a system-design lesson keeps many English terms.
    EXPECT_TRUE(podclass::services::spoken_text_fits_language(
        "load balancer और cache server का काम traffic को बांटना है, database replication latency घटाता है", "hi"));
    EXPECT_FALSE(podclass::services::spoken_text_fits_language("load balancer distributes traffic across servers using caching and replication", "hi"));
}
