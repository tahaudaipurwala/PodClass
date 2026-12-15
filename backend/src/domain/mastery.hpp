// mastery.hpp - when to review a concept again, and how likely it is that the student knows it.
//
// Two small, well-known models, both pure functions (no clock, no database):
//   * schedule(): the SM-2 spaced-repetition rule (Wozniak, 1990). NOT FSRS; do not call it that.
//   * update_knowledge(): one Bayesian Knowledge Tracing step (Corbett & Anderson, 1995) with fixed,
//     untuned parameters. The number is an estimate for ordering and display, not a measurement.
#pragma once

#include <cstdint>
#include <optional>
#include <string_view>

namespace podclass::domain {

enum class Grade { Again, Hard, Good, Easy };

[[nodiscard]] std::string_view to_string(Grade grade) noexcept;
[[nodiscard]] std::optional<Grade> grade_from_string(std::string_view text) noexcept;

struct Schedule {
    double ease = 2.5;      // never below 1.3
    int interval_days = 0;  // days until the next review (0 = again in 10 minutes)
    int reps = 0;           // successful reviews in a row
    int lapses = 0;         // times forgotten
};

// The schedule after answering `grade`. `due_in_seconds` is when to show the card next.
struct ScheduleResult {
    Schedule schedule;
    std::int64_t due_in_seconds = 0;
};

[[nodiscard]] ScheduleResult schedule(const Schedule& current, Grade grade) noexcept;

struct KnowledgeParams {
    double slip = 0.10;   // knows it but answers wrong
    double guess = 0.20;  // does not know it but answers right (self-graded cards: low)
    double learn = 0.15;  // chance of learning it from one more look
};

// Probability that the student knows the concept after this answer (Hard and better count as correct).
[[nodiscard]] double update_knowledge(double p_known, Grade grade, const KnowledgeParams& params = {}) noexcept;

}  // namespace podclass::domain
