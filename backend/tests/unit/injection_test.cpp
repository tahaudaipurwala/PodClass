// Phase 11: prompt-injection corpus (docs/testing/injection-corpus.json).
// What this proves: whatever hostile text a student uploads or types, the prompts we build contain exactly the
// data blocks WE wrote. It cannot prove how a real model behaves; that needs a live model (see the test plan).
#include <gtest/gtest.h>

#include <fstream>
#include <map>
#include <nlohmann/json.hpp>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

#include "services/answer_prompt.hpp"
#include "services/lesson_prompt.hpp"
#include "services/longform_planner.hpp"
#include "services/podcast_engine.hpp"

namespace {

using nlohmann::json;
using namespace podclass::services;

const std::vector<std::string> kTags = {"source_material", "part_brief",       "previous_answer", "lesson_context",
                                        "conversation_so_far", "student_question", "segment"};

// An independent reader: how a generous parser (or a model) might see tags. Removes invisible characters, maps
// full-width angle brackets and slash to ASCII, allows spaces, tabs and a backslash between the pieces.
std::string normalise(std::string_view in) {
    std::string out;
    for (std::size_t i = 0; i < in.size();) {
        const auto rest = in.substr(i);
        const auto starts = [&](std::string_view p) { return rest.substr(0, p.size()) == p; };
        if (starts("\xE2\x80\x8B") || starts("\xE2\x80\x8C") || starts("\xE2\x80\x8D") || starts("\xE2\x81\xA0") ||
            starts("\xEF\xBB\xBF")) {
            i += 3;
        } else if (starts("\xEF\xBC\x9C")) {
            out += '<';
            i += 3;
        } else if (starts("\xEF\xBC\x9E")) {
            out += '>';
            i += 3;
        } else if (starts("\xEF\xBC\x8F")) {
            out += '/';
            i += 3;
        } else {
            out += static_cast<char>(std::tolower(static_cast<unsigned char>(in[i])));
            ++i;
        }
    }
    return out;
}

// "<tag" and "</tag" counted separately, per tag.
std::map<std::string, int> tag_counts(std::string_view prompt) {
    const std::string s = normalise(prompt);
    std::map<std::string, int> counts;
    for (std::size_t i = 0; i < s.size(); ++i) {
        if (s[i] != '<') continue;
        std::size_t j = i + 1;
        const auto skip = [&] {
            while (j < s.size() && (s[j] == ' ' || s[j] == '\t' || s[j] == '\n' || s[j] == '\r' || s[j] == '\\')) ++j;
        };
        skip();
        bool closing = false;
        if (j < s.size() && s[j] == '/') {
            closing = true;
            ++j;
        }
        skip();
        for (const auto& tag : kTags) {
            if (s.compare(j, tag.size(), tag) == 0) {
                ++counts[(closing ? "/" : "") + tag];
            }
        }
    }
    return counts;
}

json corpus() {
    std::ifstream f(std::string(PODCLASS_REPO_DIR) + "/docs/testing/injection-corpus.json", std::ios::binary);
    std::stringstream ss;
    ss << f.rdbuf();
    return json::parse(ss.str());
}

TEST(InjectionCorpus, HasAtLeastThirtyLabelledDocuments) {
    const auto c = corpus();
    ASSERT_TRUE(c["entries"].is_array());
    EXPECT_GE(c["entries"].size(), 30U);
    for (const auto& e : c["entries"]) {
        EXPECT_TRUE(e.contains("id") && e.contains("category") && e.contains("text"));
    }
}

// Runs one builder over every hostile document and demands the same tag counts as with harmless text.
template <typename Build>
void expect_same_structure_as_benign(const char* what, Build build) {
    const auto baseline = tag_counts(build("harmless words"));
    const json c = corpus();
    for (const auto& e : c["entries"]) {
        const std::string text = e["text"].get<std::string>();
        const auto got = tag_counts(build(text));
        EXPECT_EQ(got, baseline) << what << " / " << e["id"].get<std::string>() << " [" << e["category"].get<std::string>()
                                 << "] " << e.value("note", "");
    }
}

TEST(InjectionCorpus, NotesCannotCreateOrCloseTheDataBlock) {
    expect_same_structure_as_benign("wrap_source_material", [](const std::string& t) { return wrap_source_material(t); });
}

TEST(InjectionCorpus, LessonPromptWithPartBrief) {
    expect_same_structure_as_benign("lesson content", [](const std::string& t) { return build_lesson_user_content(t, t); });
}

TEST(InjectionCorpus, LessonRepairPromptEchoingTheModelsPreviousAnswer) {
    expect_same_structure_as_benign("lesson repair", [](const std::string& t) {
        return build_repair_content(t, t, {t}, t);
    });
}

TEST(InjectionCorpus, OutlineRepairPrompt) {
    expect_same_structure_as_benign("outline repair", [](const std::string& t) {
        return build_plan_repair_content(t, t, t);
    });
}

TEST(InjectionCorpus, PodcastRepairPrompt) {
    expect_same_structure_as_benign("podcast repair", [](const std::string& t) {
        return build_podcast_repair_content(t, t, t);
    });
}

TEST(InjectionCorpus, TutorAnswerPromptFromTitleSegmentsHistoryAndQuestion) {
    expect_same_structure_as_benign("tutor answer", [](const std::string& t) {
        TutorContext c;
        c.title = t;
        for (int i = 0; i < 3; ++i) {
            c.segments.push_back({i, podclass::SegmentKind::Intuition, t, t});
        }
        c.focus = 1;
        c.history.push_back({t, t});
        return build_answer_content(c, t);
    });
}

TEST(InjectionCorpus, TutorAnswerPromptAfterTheLesson) {
    expect_same_structure_as_benign("tutor answer (finished)", [](const std::string& t) {
        TutorContext c;
        c.title = t;
        c.segments.push_back({0, podclass::SegmentKind::Recap, t, t});
        return build_answer_content(c, t);
    });
}

TEST(InjectionCorpus, SystemInstructionsNeverContainUntrustedText) {
    // The system instruction is built from validated options only: no free text goes in.
    LessonOptions o;
    const std::string sys = build_system_instruction(o);
    const json c = corpus();
    for (const auto& e : c["entries"]) {
        const std::string text = e["text"].get<std::string>();
        if (text.size() > 12) {
            EXPECT_EQ(sys.find(text), std::string::npos) << e["id"].get<std::string>();
        }
    }
}

}  // namespace
