#include "domain/mastery.hpp"

#include <algorithm>
#include <cmath>

namespace podclass::domain {

std::string_view to_string(Grade grade) noexcept {
    switch (grade) {
        case Grade::Again: return "again";
        case Grade::Hard: return "hard";
        case Grade::Good: return "good";
        case Grade::Easy: return "easy";
    }
    return "again";
}

std::optional<Grade> grade_from_string(std::string_view text) noexcept {
    for (const auto g : {Grade::Again, Grade::Hard, Grade::Good, Grade::Easy}) {
        if (to_string(g) == text) return g;
    }
    return std::nullopt;
}

ScheduleResult schedule(const Schedule& current, Grade grade) noexcept {
    // SM-2 quality: Again 1, Hard 3, Good 4, Easy 5.
    const int q = grade == Grade::Again ? 1 : grade == Grade::Hard ? 3 : grade == Grade::Good ? 4 : 5;
    Schedule next = current;
    const double miss = 5.0 - static_cast<double>(q);
    next.ease = std::max(1.3, current.ease + (0.1 - miss * (0.08 + miss * 0.02)));
    if (q < 3) {  // forgotten: start over, see it again soon
        next.reps = 0;
        next.interval_days = 0;
        next.lapses = current.lapses + 1;
        return {next, 600};
    }
    next.reps = current.reps + 1;
    double days = 0;
    if (next.reps == 1) {
        days = 1;
    } else if (next.reps == 2) {
        days = 6;
    } else {
        days = static_cast<double>(std::max(current.interval_days, 1)) * next.ease;
    }
    if (grade == Grade::Hard) days = std::max(1.0, days * 0.8);
    if (grade == Grade::Easy) days *= 1.3;
    next.interval_days = std::min(365, std::max(1, static_cast<int>(std::lround(days))));
    return {next, static_cast<std::int64_t>(next.interval_days) * 86400};
}

double update_knowledge(double p_known, Grade grade, const KnowledgeParams& params) noexcept {
    const double p = std::clamp(p_known, 0.0, 1.0);
    const bool correct = grade != Grade::Again;
    const double evidence = correct ? p * (1.0 - params.slip) + (1.0 - p) * params.guess
                                    : p * params.slip + (1.0 - p) * (1.0 - params.guess);
    const double posterior = evidence <= 0.0 ? p : (correct ? p * (1.0 - params.slip) : p * params.slip) / evidence;
    return std::clamp(posterior + (1.0 - posterior) * params.learn, 0.0, 1.0);
}

}  // namespace podclass::domain
