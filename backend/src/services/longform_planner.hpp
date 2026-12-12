// longform_planner.hpp - notes in, validated session outline out (Module H).
//
//   notes ──► limits ──► prompt (topic-aware outline, minutes per part) ──► LLM ──► parse + validate ──► LongFormPlan
//                                                                           ▲                │ problems
//                                                                           └── one repair ◄─┘
// The notes are untrusted data (wrapped in <source_material>). The model has no tools; its answer is forced into a
// JSON schema and checked by longform_validator before any lesson is written.
#pragma once

#include <memory>
#include <stop_token>
#include <string>
#include <string_view>

#include "domain/longform.hpp"
#include "domain/result.hpp"
#include "providers/llm_provider.hpp"

namespace podclass::services {

inline constexpr int kMinSessionMinutes = 6;
inline constexpr int kMaxSessionMinutes = 60;
// Parts of about this length keep each lesson small enough to write reliably and to start playing quickly.
inline constexpr int kPreferredPartMinutes = 6;

struct PlanOptions {
    std::string language = "en";  // en | hi
    int target_minutes = 20;      // 6..60
};

struct GeneratedPlan {
    LongFormPlan plan;
    int attempts = 0;  // 1, or 2 when the repair was needed
    std::string model;
    int input_tokens = 0;
    int output_tokens = 0;
    // False when the parts add up to more than 20 % away from the target: still usable, but the caller can say
    // "this plan is 17 minutes, not 30".
    bool near_target = true;
};

[[nodiscard]] std::string build_plan_system_instruction(const PlanOptions& options);
[[nodiscard]] std::string build_plan_repair_content(std::string_view notes, std::string_view previous_answer,
                                                    const std::string& problems);

class LongFormPlanner {
public:
    explicit LongFormPlanner(std::shared_ptr<providers::ILLMProvider> llm);

    // Cheap checks: empty or too long notes, bad language or minutes. No LLM call is made on failure.
    [[nodiscard]] static Result<void> validate_request(std::string_view notes, const PlanOptions& options);

    // Errors: InvalidArgument, ParseError (still invalid after the repair), Cancelled, or any provider error.
    [[nodiscard]] Result<GeneratedPlan> plan(std::string_view notes, const PlanOptions& options, std::stop_token token) const;

private:
    std::shared_ptr<providers::ILLMProvider> llm_;
};

}  // namespace podclass::services
