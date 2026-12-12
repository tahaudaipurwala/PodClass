// longform.hpp - Module H: a long listening session planned as a list of parts.
//
// One lesson covers a few minutes. A 30-minute session is an OUTLINE of parts, each part a focused lesson on one
// topic from the student's material. The plan is plain data so the student can read it before anything is voiced.
#pragma once

#include <string>
#include <vector>

namespace podclass {

struct PlanPart {
    std::string title;  // shown in the player and the library, e.g. "Why the two metals matter"
    std::string focus;  // one or two sentences telling the lesson writer what this part must cover
    int minutes = 0;    // planned listening time, whole minutes
};

struct LongFormPlan {
    std::string title;
    std::string language;  // "en" | "hi"
    std::vector<PlanPart> parts;
};

[[nodiscard]] inline int total_minutes(const LongFormPlan& plan) noexcept {
    int sum = 0;
    for (const auto& p : plan.parts) sum += p.minutes;
    return sum;
}

}  // namespace podclass
