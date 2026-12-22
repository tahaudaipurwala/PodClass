// quiz_service.hpp - multiple-choice quizzes made from a finished lesson.
//
// The model writes N questions with four options, the right one and a short explanation. The server checks the shape
// (exactly four different, non-empty options; a valid right answer), SHUFFLES the options itself (models like to put the
// right answer second), and keeps the right answer and explanation to itself until a question is answered, so the
// answer cannot be read from the page. Marking is plain comparison, not a model's opinion.
//
// Honest limits: whether a question is GOOD (fair, unambiguous, only one defensible answer) is the model's work and has
// not been checked by a teacher. Quizzes live in memory (lost on restart); score history is kept by the app in the
// browser.
#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"
#include "storage/lesson_repository.hpp"

namespace podclass::services {

struct QuizQuestionView {
    int index = 0;
    std::string question;
    std::string topic;
    std::vector<std::string> options;
    bool answered = false;
    int choice = -1;   // -1 = skipped or timed out
    int correct = -1;  // revealed only once answered
    bool right = false;
    std::string explanation;  // revealed only once answered
};

struct QuizView {
    std::string id, lesson_id, title;
    std::vector<QuizQuestionView> questions;
    int score = 0;
    int answered = 0;
    bool finished = false;
};

class QuizService {
public:
    static constexpr int kMinQuestions = 3;
    static constexpr int kMaxQuestions = 10;
    static constexpr std::size_t kMaxQuizzes = 50;

    QuizService(std::shared_ptr<storage::ILessonRepository> lessons, std::shared_ptr<providers::ILLMProvider> llm);

    [[nodiscard]] static bool is_quiz_id(const std::string& id);
    // Turns the model's JSON into validated questions with shuffled options; wrong-shaped ones are dropped.
    struct Item {
        std::string question, topic, explanation;
        std::vector<std::string> options;
        int correct = 0;
        bool answered = false;
        int choice = -1;
    };
    [[nodiscard]] static std::vector<Item> clean(const nlohmann::json& raw, std::size_t wanted);

    [[nodiscard]] Result<QuizView> start(const std::string& lesson_id, int count, std::stop_token token);
    [[nodiscard]] Result<QuizView> answer(const std::string& id, int index, int choice);
    [[nodiscard]] Result<QuizView> get(const std::string& id);

private:
    struct Quiz {
        std::string id, lesson_id, title;
        std::vector<Item> items;
        std::uint64_t serial = 0;
    };
    [[nodiscard]] static QuizView view_of(const Quiz& quiz);

    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<providers::ILLMProvider> llm_;
    std::mutex mutex_;
    std::map<std::string, Quiz> quizzes_;
    std::uint64_t counter_ = 0;
};

}  // namespace podclass::services
