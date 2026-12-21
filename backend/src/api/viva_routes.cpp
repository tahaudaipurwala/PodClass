#include "api/viva_routes.hpp"

#include "util/ids.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

json exam_json(const services::VivaView& v) {
    json questions = json::array();
    for (const auto& q : v.questions) {
        json item = {{"index", q.index}, {"question", q.question}, {"answered", q.answered}};
        if (q.answered) {
            item["score"] = q.score;
            item["answer"] = q.answer;
            item["feedback"] = q.feedback;
            item["covered"] = q.covered;
            item["missed"] = q.missed;
            item["key_points"] = q.key_points;
        }
        questions.push_back(std::move(item));
    }
    return {{"id", v.id}, {"lesson_id", v.lesson_id}, {"title", v.title}, {"questions", questions}, {"total", v.total},
            {"maximum", v.maximum}, {"answered", v.answered}, {"finished", v.finished}};
}

ApiResponse reply(int status, const json& body) {
    auto r = json_response(status, body);
    r.headers.emplace_back("Cache-Control", "no-store");
    return r;
}

}  // namespace

void register_viva_routes(Router& router, std::shared_ptr<services::VivaService> service) {
    router.add(Route{Method::Post, "/api/v1/lessons/{id}/viva", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         const json body = request.body.empty() ? json::object() : json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         const int count = body.contains("count") && body["count"].is_number_integer() ? body["count"].get<int>() : 5;
                         auto exam = service->start(id, count, request.server_stop);
                         if (!exam) return error_response(exam.error(), request.request_id);
                         return reply(201, exam_json(*exam));
                     },
                     {"application/json"}});
    router.add(Route{Method::Get, "/api/v1/vivas/{id}", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!services::VivaService::is_viva_id(id)) return error_response(404, "not_found", "no such exam", false, request.request_id);
                         auto exam = service->get(id);
                         if (!exam) return error_response(exam.error(), request.request_id);
                         return reply(200, exam_json(*exam));
                     }});
    router.add(Route{Method::Post, "/api/v1/vivas/{id}/answer", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!services::VivaService::is_viva_id(id)) return error_response(404, "not_found", "no such exam", false, request.request_id);
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("index") || !body["index"].is_number_integer() || !body.contains("answer") ||
                             !body["answer"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"index\": 0, \"answer\": \"...\"}", false, request.request_id);
                         }
                         auto exam = service->answer(id, body["index"].get<int>(), body["answer"].get<std::string>(), request.server_stop);
                         if (!exam) return error_response(exam.error(), request.request_id);
                         return reply(200, exam_json(*exam));
                     },
                     {"application/json"}});
    router.add(Route{Method::Post, "/api/v1/lessons/{id}/socratic", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         const json body = request.body.empty() ? json::object() : json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         std::vector<services::SocraticTurn> history;
                         if (body.contains("history")) {
                             if (!body["history"].is_array()) return error_response(400, "invalid_argument", "history must be a list", false, request.request_id);
                             for (const auto& t : body["history"]) {
                                 if (!t.is_object() || !t.contains("role") || !t["role"].is_string() || !t.contains("text") || !t["text"].is_string()) {
                                     return error_response(400, "invalid_argument", "each turn needs role and text", false, request.request_id);
                                 }
                                 history.push_back({t["role"].get<std::string>(), t["text"].get<std::string>()});
                             }
                         }
                         auto r = service->socratic(id, history, request.server_stop);
                         if (!r) return error_response(r.error(), request.request_id);
                         return reply(200, {{"question", r->question}, {"hint_level", r->hint_level}, {"understood", r->understood}, {"wrap_up", r->wrap_up}});
                     },
                     {"application/json"}});
}

}  // namespace podclass::api
