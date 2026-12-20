// review_repository.hpp - flashcards made from a lesson's own segments, with their review schedule.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "domain/mastery.hpp"
#include "domain/result.hpp"

namespace podclass::storage {

struct Concept {
    std::string id;  // "cpt_" + 16 hex
    std::string lesson_id;
    int segment_index = 0;
    std::string lesson_title;
    std::string front;  // the prompt: "<lesson title> - <what kind of segment>"
    std::string back;   // the lesson's own text for that segment (display text)
    domain::Schedule schedule;
    double p_known = 0.3;
    std::int64_t due_at = 0;  // Unix seconds
    std::int64_t last_reviewed_at = 0;
};

struct LessonMastery {
    std::string lesson_id;
    std::string title;
    int cards = 0;
    int due = 0;
    int mastered = 0;
    double average_p_known = 0.0;
};

struct MasterySummary {
    int total = 0;
    int due = 0;
    int mastered = 0;  // p_known >= 0.85
    double average_p_known = 0.0;
    std::vector<LessonMastery> lessons;
};

class IReviewRepository {
public:
    virtual ~IReviewRepository() = default;
    // Makes a card for each teaching segment of the lesson that has none yet (due now). Returns how many were added.
    virtual Result<int> sync_lesson(const std::string& lesson_id, std::int64_t now) = 0;
    virtual Result<std::vector<Concept>> due(std::int64_t now, int limit) = 0;
    virtual Result<Concept> get_concept(const std::string& id) = 0;
    virtual Result<void> save_review(const Concept& updated) = 0;
    virtual Result<MasterySummary> summary(std::int64_t now) = 0;
};

}  // namespace podclass::storage
