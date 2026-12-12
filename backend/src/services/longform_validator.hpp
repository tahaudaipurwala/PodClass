// longform_validator.hpp - decides whether the model's outline is a usable session plan.
//
//   * shape: title, language, parts of {title, focus, minutes};
//   * 2 to 12 parts, each 3 to 10 minutes, the total within 50 % of the target (a total outside 20 % is flagged
//     by the planner, not refused);
//   * part titles are different from each other, plain text, 1-80 characters; focus is 10-400 characters;
//   * the text is in the language that was asked for.
// Problems are plain sentences so they can be sent back to the model in a repair request.
#pragma once

#include <nlohmann/json.hpp>
#include <string>
#include <string_view>
#include <vector>

#include "domain/longform.hpp"
#include "domain/result.hpp"

namespace podclass::services {

struct PlanLimits {
    std::size_t min_parts = 2;
    std::size_t max_parts = 12;
    int min_part_minutes = 3;
    int max_part_minutes = 10;
    std::size_t max_title_chars = 80;
    std::size_t min_focus_chars = 10;
    std::size_t max_focus_chars = 400;
    // Allowed distance between the planned total and the target, as a percentage of the target.
    int total_tolerance_percent = 50;
};

[[nodiscard]] nlohmann::json plan_schema_for_llm();

// All problems found (empty = valid), at most `max_problems`. `target_minutes` is what the student asked for.
[[nodiscard]] std::vector<std::string> find_plan_problems(const LongFormPlan& plan, int target_minutes,
                                                          const PlanLimits& limits = {}, std::size_t max_problems = 10);

[[nodiscard]] Result<LongFormPlan> plan_from_json(const nlohmann::json& value);
[[nodiscard]] nlohmann::json plan_to_json(const LongFormPlan& plan);

// Text from the model -> a valid plan, or ParseError listing the problems.
[[nodiscard]] Result<LongFormPlan> parse_plan(std::string_view text, int target_minutes, std::string_view language,
                                              const PlanLimits& limits = {});

}  // namespace podclass::services
