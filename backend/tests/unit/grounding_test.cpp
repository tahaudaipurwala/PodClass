#include "services/grounding.hpp"

#include <gtest/gtest.h>

using podclass::services::Grounding;

namespace {
const char* kNotes = "Ohm's law says that voltage equals current times resistance. A resistor limits the current in a circuit.";
}

TEST(Grounding, SentencesBuiltFromTheNotesAreGrounded) {
    Grounding g(kNotes);
    const auto r = g.check("Voltage equals current times resistance in a circuit.");
    ASSERT_EQ(r.size(), 1U);
    EXPECT_TRUE(r[0].counted);
    EXPECT_TRUE(r[0].grounded);
    EXPECT_GT(r[0].support, 0.8);
}

TEST(Grounding, SentencesAboutOtherThingsAreFlagged) {
    Grounding g(kNotes);
    const auto r = g.check("Georg Ohm published his famous treatise in Berlin during 1827.");
    ASSERT_EQ(r.size(), 1U);
    EXPECT_TRUE(r[0].counted);
    EXPECT_FALSE(r[0].grounded);
}

TEST(Grounding, ShortSentencesGetNoVerdictAndNothingToJudgeIsMinusOne) {
    Grounding g(kNotes);
    const auto r = g.check("Let us begin.");
    ASSERT_EQ(r.size(), 1U);
    EXPECT_FALSE(r[0].counted);
    EXPECT_EQ(g.score("Let us begin."), -1.0);
    EXPECT_EQ(g.score(""), -1.0);
}

TEST(Grounding, ScoreIsTheShareOfGroundedSentences) {
    Grounding g(kNotes);
    const std::string text = "Voltage equals current times resistance. Georg Ohm published his famous treatise in Berlin during 1827.";
    EXPECT_NEAR(g.score(text), 0.5, 1e-9);
}

TEST(Grounding, CaseAndSimplePluralsDoNotMatter) {
    Grounding g("Resistors limit CURRENTS inside circuits.");
    EXPECT_TRUE(g.check("The resistor limits the current inside a circuit.")[0].grounded);
}

TEST(Grounding, HindiWordsAndTheDandaAreHandled) {
    Grounding g("ओम का नियम वोल्टेज करंट प्रतिरोध। प्रतिरोध करंट को सीमित करता है।");
    const auto r = g.check("वोल्टेज करंट प्रतिरोध नियम।");
    ASSERT_EQ(r.size(), 1U);
    EXPECT_TRUE(r[0].grounded);
}

TEST(Grounding, HostileInputDoesNotBreakIt) {
    Grounding g(std::string("\xFF\xFE\xC0\x80 ") + kNotes);
    EXPECT_NO_THROW(static_cast<void>(g.check(std::string(100000, 'a') + " b. \xF0\x9F")));
}
