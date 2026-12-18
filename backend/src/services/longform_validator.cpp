#include "services/longform_validator.hpp"

#include <algorithm>
#include <cctype>
#include <set>

#include "domain/languages.hpp"
#include "services/language_check.hpp"

namespace podclass::services {
namespace {

using nlohmann::json;

bool looks_like_markup(std::string_view t) {
    for (const std::string_view bad : {"<", ">", "```", "http://", "https://", "www.", "$$", "**", "##", "\\("}) {
        if (t.find(bad) != std::string_view::npos) return true;
    }
    return false;
}

std::string lowered(std::string_view s) {
    std::string out(s);
    std::transform(out.begin(), out.end(), out.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

}  // namespace

json plan_schema_for_llm() {
    return {{"type", "object"},
            {"properties",
             {{"title", {{"type", "string"}}},
              {"language", {{"type", "string"}}},
              {"parts",
               {{"type", "array"},
                {"items",
                 {{"type", "object"},
                  {"properties",
                   {{"title", {{"type", "string"}}}, {"focus", {{"type", "string"}}}, {"minutes", {{"type", "integer"}}}}},
                  {"required", {"title", "focus", "minutes"}}}}}}}},
            {"required", {"title", "language", "parts"}}};
}

Result<LongFormPlan> plan_from_json(const json& v) {
    auto fail = [](std::string m) { return Result<LongFormPlan>(Error{ErrorCode::ParseError, std::move(m)}); };
    if (!v.is_object()) return fail("the plan must be a JSON object");
    if (!v.contains("title") || !v["title"].is_string()) return fail("the plan needs a title");
    if (!v.contains("language") || !v["language"].is_string()) return fail("the plan needs a language");
    if (!v.contains("parts") || !v["parts"].is_array()) return fail("the plan needs a list of parts");
    LongFormPlan plan;
    plan.title = v["title"].get<std::string>();
    plan.language = v["language"].get<std::string>();
    std::size_t n = 0;
    for (const auto& p : v["parts"]) {
        ++n;
        if (!p.is_object() || !p.contains("title") || !p["title"].is_string() || !p.contains("focus") ||
            !p["focus"].is_string() || !p.contains("minutes") || !p["minutes"].is_number_integer()) {
            return fail("part " + std::to_string(n) + " needs a title, a focus and whole minutes");
        }
        const auto minutes = p["minutes"].get<long long>();
        if (minutes < 0 || minutes > 1000) return fail("part " + std::to_string(n) + " has an impossible number of minutes");
        plan.parts.push_back({p["title"].get<std::string>(), p["focus"].get<std::string>(), static_cast<int>(minutes)});
    }
    return plan;
}

json plan_to_json(const LongFormPlan& plan) {
    json parts = json::array();
    for (const auto& p : plan.parts) parts.push_back({{"title", p.title}, {"focus", p.focus}, {"minutes", p.minutes}});
    return {{"title", plan.title}, {"language", plan.language}, {"parts", parts}};
}

std::vector<std::string> find_plan_problems(const LongFormPlan& plan, int target_minutes, const PlanLimits& lim,
                                            std::size_t max_problems) {
    std::vector<std::string> out;
    auto add = [&](std::string p) {
        if (out.size() < max_problems) out.push_back(std::move(p));
    };
    if (!Languages::single_script_ok(plan.language)) add("The language must be one PodClass supports for sessions (Hinglish is not available; use Hindi).");
    if (plan.title.empty() || plan.title.size() > lim.max_title_chars) {
        add("The title must be between 1 and " + std::to_string(lim.max_title_chars) + " characters.");
    }
    if (looks_like_markup(plan.title)) add("The title must be plain text.");
    if (plan.parts.size() < lim.min_parts) add("The plan needs at least " + std::to_string(lim.min_parts) + " parts.");
    if (plan.parts.size() > lim.max_parts) add("The plan has more than " + std::to_string(lim.max_parts) + " parts.");

    std::set<std::string> seen_titles;
    std::string all = plan.title + "\n";
    for (std::size_t i = 0; i < plan.parts.size(); ++i) {
        const auto& p = plan.parts[i];
        const std::string where = "Part " + std::to_string(i + 1);
        if (p.title.empty() || p.title.size() > lim.max_title_chars) {
            add(where + " needs a title of 1 to " + std::to_string(lim.max_title_chars) + " characters.");
        } else if (!seen_titles.insert(lowered(p.title)).second) {
            add(where + " has the same title as an earlier part; every part must cover something different.");
        }
        if (p.focus.size() < lim.min_focus_chars || p.focus.size() > lim.max_focus_chars) {
            add(where + " needs a focus of " + std::to_string(lim.min_focus_chars) + " to " +
                std::to_string(lim.max_focus_chars) + " characters saying what it covers.");
        }
        if (looks_like_markup(p.title) || looks_like_markup(p.focus)) add(where + " must be plain text, with no markup or links.");
        if (p.minutes < lim.min_part_minutes || p.minutes > lim.max_part_minutes) {
            add(where + " is " + std::to_string(p.minutes) + " minutes; each part must be " + std::to_string(lim.min_part_minutes) +
                " to " + std::to_string(lim.max_part_minutes) + " minutes.");
        }
        all += p.title + "\n" + p.focus + "\n";
    }
    if (!plan.parts.empty() && target_minutes > 0) {
        const int total = total_minutes(plan);
        const int slack = target_minutes * lim.total_tolerance_percent / 100;
        if (total < target_minutes - slack || total > target_minutes + slack) {
            add("The parts add up to " + std::to_string(total) + " minutes but about " + std::to_string(target_minutes) +
                " were asked for.");
        }
    }
    if (Languages::single_script_ok(plan.language) && !spoken_text_fits_language(all, plan.language)) {
        add(plan.language == "hi" ? "The plan must be written in Hindi (Devanagari script); English technical terms are fine."
                                  : "The plan must be written in " + std::string(Languages::find(plan.language)->english_name) + ".");
    }
    return out;
}

Result<LongFormPlan> parse_plan(std::string_view text, int target_minutes, std::string_view language, const PlanLimits& limits) {
    const json doc = json::parse(text, nullptr, /*allow_exceptions=*/false);
    if (doc.is_discarded()) return Error{ErrorCode::ParseError, "the model did not return valid JSON"};
    auto plan = plan_from_json(doc);
    if (!plan) return plan;
    if (plan->language != language) {
        return Error{ErrorCode::ParseError, "the plan is marked as " + plan->language + " but " + std::string(language) + " was requested"};
    }
    const auto problems = find_plan_problems(*plan, target_minutes, limits);
    if (!problems.empty()) {
        std::string joined;
        for (const auto& p : problems) joined += (joined.empty() ? "" : " ") + p;
        return Error{ErrorCode::ParseError, joined};
    }
    return plan;
}

}  // namespace podclass::services
