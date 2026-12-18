#include <gtest/gtest.h>

#include <set>
#include <string>

#include "domain/languages.hpp"
#include "domain/voice.hpp"
#include "services/language_check.hpp"
#include "services/lesson_prompt.hpp"

using namespace podclass;
using namespace podclass::services;

TEST(Languages, TheCatalogueIsConsistent) {
    std::set<std::string> seen;
    for (const auto& l : Languages::all()) {
        EXPECT_TRUE(seen.insert(std::string(l.code)).second) << l.code;
        EXPECT_FALSE(l.english_name.empty()) << l.code;
        EXPECT_FALSE(l.native_name.empty()) << l.code;
        EXPECT_TRUE(l.region == "Europe" || l.region == "Asia" || l.region == "Middle East and Africa") << l.code;
    }
    EXPECT_GE(Languages::all().size(), 40U);
    for (const char* code : {"en", "hi", "hinglish", "de", "ru", "tr", "mn", "ja", "ar", "ar-eg", "fa", "ko", "zh"}) {
        EXPECT_TRUE(Languages::known(code)) << code;
    }
    EXPECT_FALSE(Languages::known("xx"));
    EXPECT_FALSE(Languages::single_script_ok("hinglish"));
    EXPECT_TRUE(Languages::single_script_ok("hi"));
}

TEST(Languages, EveryVoiceSpeaksAKnownLanguageWithPhonemeRules) {
    for (const auto& v : VoiceLibrary::all()) {
        const auto* l = Languages::find(v.language);
        ASSERT_NE(l, nullptr) << v.id;
        if (v.language != "en" && v.engine != "gemini-tts") {
            EXPECT_FALSE(l->espeak.empty()) << v.id << " needs an espeak voice code";
        }
    }
}

TEST(Languages, ScriptsAreTelledApart) {
    EXPECT_EQ(script_of(U'a'), Script::Latin);
    EXPECT_EQ(script_of(U'ü'), Script::Latin);
    EXPECT_EQ(script_of(U'ж'), Script::Cyrillic);
    EXPECT_EQ(script_of(U'ω'), Script::Greek);
    EXPECT_EQ(script_of(U'ع'), Script::Arabic);
    EXPECT_EQ(script_of(U'क'), Script::Devanagari);
    EXPECT_EQ(script_of(U'।'), Script::Other);  // danda
    EXPECT_EQ(script_of(U'あ'), Script::Kana);
    EXPECT_EQ(script_of(U'日'), Script::Han);
    EXPECT_EQ(script_of(U'한'), Script::Hangul);
    EXPECT_EQ(script_of(U'5'), Script::Other);
}

TEST(LanguageCheck, OtherLanguagesAreJudgedByTheirOwnScript) {
    const char* russian = "Сегодня мы разберём закон Ома и посмотрим, как связаны напряжение и сопротивление.";
    const char* german = "Heute schauen wir uns das Ohmsche Gesetz an und sehen, wie Spannung und Widerstand zusammenhängen.";
    const char* english = "Today we look at Ohm's law and see how voltage and resistance are connected to each other.";
    EXPECT_TRUE(spoken_text_fits_language(russian, "ru"));
    EXPECT_FALSE(spoken_text_fits_language(english, "ru"));  // would be read with Russian rules
    EXPECT_TRUE(spoken_text_fits_language(german, "de"));
    EXPECT_FALSE(spoken_text_fits_language(russian, "de"));
    EXPECT_TRUE(spoken_text_fits_language("Сегодня мы изучим voltage и current в цепи простыми словами.", "ru"));
    EXPECT_TRUE(spoken_text_fits_language("ok", "ru"));  // too short to judge
    EXPECT_TRUE(spoken_text_fits_language("اليوم سنتعلم قانون أوم ونرى كيف يرتبط الجهد بالمقاومة.", "ar-eg"));
    EXPECT_TRUE(spoken_text_fits_language("今日はオームの法則を学び、電圧と抵抗の関係を見ていきます。", "ja"));
    EXPECT_FALSE(spoken_text_fits_language(english, "ja"));
}

TEST(LessonPrompt, EveryLanguageGetsARuleNamingIt) {
    EXPECT_NE(generic_language_rule("tr").find("Turkish"), std::string::npos);
    EXPECT_NE(generic_language_rule("ru").find("not in Latin letters"), std::string::npos);
    EXPECT_NE(generic_language_rule("de").find("Latin letters"), std::string::npos);
    EXPECT_NE(generic_language_rule("ar-eg").find("Egyptian"), std::string::npos);
    EXPECT_NE(generic_language_rule("en").find("English"), std::string::npos);
}

#include <fstream>
#include <sstream>

#include <nlohmann/json.hpp>

// The lesson schema is what the model is told it may answer with: it must list exactly the catalogue.
TEST(Languages, TheLessonSchemaListsExactlyTheCatalogue) {
    std::ifstream in(std::string(PODCLASS_REPO_DIR) + "/backend/schemas/lesson.schema.json");
    ASSERT_TRUE(in.good());
    std::stringstream text;
    text << in.rdbuf();
    const auto schema = nlohmann::json::parse(text.str());
    std::set<std::string> from_schema;
    for (const auto& code : schema["properties"]["language"]["enum"]) from_schema.insert(code.get<std::string>());
    std::set<std::string> from_catalogue;
    for (const auto& l : Languages::all()) from_catalogue.insert(std::string(l.code));
    EXPECT_EQ(from_schema, from_catalogue);
}
