// viva_service.hpp - two ways to practise a lesson by being asked, not told.
//
//  * Viva (oral exam): the model writes N questions about a lesson with a hidden rubric (key points). The student
//    answers one at a time (typed, or spoken and transcribed by the existing speech-to-text route); each answer is
//    graded 0-3 against the rubric and the lesson, with what was covered and what was missed.
//  * Socratic: the model asks ONE guiding question at a time and never states the answer; the client keeps the
//    conversation and sends it back each turn (the server stores nothing for this mode).
//
// Honest limits: grades are a language model's judgement against the lesson, not a validated marker; they have NOT
// been compared with a human marker. Exams are kept in memory (lost on restart). The lesson text and the student's
// words are untrusted data: wrapped in tags, tag-neutralised, and told they are data.
#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"
#include "storage/lesson_repository.hpp"

namespace podclass::services {

struct VivaQuestionView {
    int index = 0;
    std::string question;
    bool answered = false;
    int score = -1;                      // 0..3 once answered
    std::string answer;                  // what the student said
    std::string feedback;
    std::vector<std::string> covered;
    std::vector<std::string> missed;
    std::vector<std::string> key_points; // shown only after the question is answered
};

struct VivaView {
    std::string id;
    std::string lesson_id;
    std::string title;
    std::vector<VivaQuestionView> questions;
    int total = 0;      // points earned so far
    int maximum = 0;    // 3 per question
    int answered = 0;
    bool finished = false;
};

struct SocraticTurn {
    std::string role;  // "student" or "tutor"
    std::string text;
};

struct SocraticReply {
    std::string question;     // the next guiding question ("" when understood)
    int hint_level = 0;       // 0 none .. 3 strong nudge
    bool understood = false;
    std::string wrap_up;      // when understood: a short summary in the student's own terms
};

class VivaService {
public:
    static constexpr int kMinQuestions = 3;
    static constexpr int kMaxQuestions = 8;
    static constexpr std::size_t kMaxAnswer = 2000;
    static constexpr std::size_t kMaxExams = 50;
    static constexpr std::size_t kMaxTurns = 16;

    VivaService(std::shared_ptr<storage::ILessonRepository> lessons, std::shared_ptr<providers::ILLMProvider> llm);

    [[nodiscard]] static bool is_viva_id(const std::string& id);

    [[nodiscard]] Result<VivaView> start(const std::string& lesson_id, int count, std::stop_token token);
    [[nodiscard]] Result<VivaView> answer(const std::string& id, int index, const std::string& text, std::stop_token token);
    [[nodiscard]] Result<VivaView> get(const std::string& id);

    [[nodiscard]] Result<SocraticReply> socratic(const std::string& lesson_id, const std::vector<SocraticTurn>& history,
                                                 std::stop_token token);

private:
    struct Question {
        std::string question;
        std::vector<std::string> key_points;
        bool answered = false;
        int score = -1;
        std::string answer, feedback;
        std::vector<std::string> covered, missed;
    };
    struct Exam {
        std::string id, lesson_id, title, language, lesson_text;
        std::vector<Question> questions;
        std::uint64_t serial = 0;
    };
    [[nodiscard]] static VivaView view_of(const Exam& exam);
    [[nodiscard]] Result<std::pair<storage::LessonRecord, std::string>> load(const std::string& lesson_id);

    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<providers::ILLMProvider> llm_;
    std::mutex mutex_;
    std::map<std::string, Exam> exams_;
    std::uint64_t counter_ = 0;
};

}  // namespace podclass::services
