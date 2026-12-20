#include "api/review_routes.hpp"

#include <cstdlib>

#include "domain/error.hpp"
#include "util/ids.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

json card_json(const storage::Concept& c, std::int64_t now) {
    return {{"id", c.id},
            {"lesson_id", c.lesson_id},
            {"lesson_title", c.lesson_title},
            {"segment", c.segment_index},
            {"front", c.front},
            {"back", c.back},
            {"p_known", c.p_known},
            {"interval_days", c.schedule.interval_days},
            {"reps", c.schedule.reps},
            {"lapses", c.schedule.lapses},
            {"due_at", c.due_at},
            {"due", c.due_at <= now}};
}

ApiResponse no_store(ApiResponse r) {
    r.headers.emplace_back("Cache-Control", "no-store");
    return r;
}

}  // namespace

namespace {

std::string clip(std::string text, std::size_t max) {
    if (text.size() > max) {
        text.resize(max);
        while (!text.empty() && (static_cast<unsigned char>(text.back()) & 0xC0U) == 0x80U) text.pop_back();
        if (!text.empty() && (static_cast<unsigned char>(text.back()) & 0x80U) != 0) text.pop_back();
    }
    return text;
}

}  // namespace

void register_review_routes(Router& router, std::shared_ptr<services::ReviewService> review, EpisodeStarter start_episode) {
    router.add(Route{Method::Post, "/api/v1/review/episode", [review, start_episode](const ApiRequest& request) {
                         // Most overdue first, and only this person's cards when sign-in is on.
                         auto all = review->due(request.may_access ? 50 : 6);
                         if (!all) return error_response(all.error(), request.request_id);
                         auto cards = all;
                         if (request.may_access) {
                             cards->clear();
                             for (const auto& c : *all) {
                                 if (cards->size() < 6 && request.may_access("lesson", c.lesson_id)) cards->push_back(c);
                             }
                         }
                         if (cards->empty()) {
                             return error_response(409, "conflict", "no cards are due: nothing to revise right now", false, request.request_id);
                         }
                         std::string notes;
                         for (const auto& c : *cards) {
                             notes += c.front + ":\n" + clip(c.back, 1500) + "\n\n";
                         }
                         const std::string brief =
                             "This is a SHORT spoken revision (about 3 minutes) of concepts the student has already learned and is about "
                             "to forget. Do not teach from scratch: recall each concept in one or two sentences, give one memory hook, and "
                             "move on. Mention every concept once.";
                         auto id = start_episode(notes, brief);
                         if (!id) return error_response(id.error(), request.request_id);
                         return no_store(json_response(202, {{"lesson_id", *id}, {"cards", cards->size()}}));
                     }});
    router.add(Route{Method::Post, "/api/v1/lessons/{id}/review-cards", [review](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         auto added = review->make_cards(id);
                         if (!added) return error_response(added.error(), request.request_id);
                         auto summary = review->summary();
                         if (!summary) return error_response(summary.error(), request.request_id);
                         return no_store(json_response(200, {{"added", *added}, {"due", summary->due}, {"total", summary->total}}));
                     }});
    router.add(Route{Method::Get, "/api/v1/review/due", [review](const ApiRequest& request) {
                         int limit = 10;
                         if (const auto it = request.query.find("limit"); it != request.query.end()) {
                             limit = std::atoi(it->second.c_str());
                             if (limit < 1 || limit > 50) return error_response(400, "invalid_argument", "limit must be 1..50", false, request.request_id);
                         }
                         auto cards = review->due(limit);
                         if (!cards) return error_response(cards.error(), request.request_id);
                         json list = json::array();
                         for (const auto& c : *cards) list.push_back(card_json(c, c.due_at));
                         return no_store(json_response(200, {{"cards", list}}));
                     }});
    router.add(Route{Method::Post, "/api/v1/review/cards/{id}/grade", [review](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_concept_id(id)) return error_response(404, "not_found", "no such card", false, request.request_id);
                         const json body = json::parse(request.body, nullptr, false);
                         const auto grade = body.is_object() && body.contains("grade") && body["grade"].is_string()
                                                ? domain::grade_from_string(body["grade"].get<std::string>())
                                                : std::nullopt;
                         if (!grade) return error_response(400, "invalid_argument", "grade must be again, hard, good or easy", false, request.request_id);
                         auto card = review->grade(id, *grade);
                         if (!card) return error_response(card.error(), request.request_id);
                         return no_store(json_response(200, card_json(*card, 0)));
                     }});
    router.add(Route{Method::Get, "/api/v1/review/summary", [review](const ApiRequest& request) {
                         auto s = review->summary();
                         if (!s) return error_response(s.error(), request.request_id);
                         json lessons = json::array();
                         for (const auto& l : s->lessons) {
                             lessons.push_back({{"lesson_id", l.lesson_id}, {"title", l.title}, {"cards", l.cards}, {"due", l.due}, {"mastered", l.mastered}, {"average_p_known", l.average_p_known}});
                         }
                         return no_store(json_response(200, {{"total", s->total}, {"due", s->due}, {"mastered", s->mastered},
                                                             {"average_p_known", s->average_p_known}, {"lessons", lessons}}));
                     }});
}

}  // namespace podclass::api
