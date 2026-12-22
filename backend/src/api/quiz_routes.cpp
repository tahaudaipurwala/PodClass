#include "api/quiz_routes.hpp"

#include "util/ids.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

json quiz_json(const services::QuizView& v) {
    json questions = json::array();
    for (const auto& q : v.questions) {
        json item = {{"index", q.index}, {"question", q.question}, {"topic", q.topic}, {"options", q.options}, {"answered", q.answered}};
        if (q.answered) {
            item["choice"] = q.choice;
            item["correct"] = q.correct;
            item["right"] = q.right;
            item["explanation"] = q.explanation;
        }
        questions.push_back(std::move(item));
    }
    return {{"id", v.id}, {"lesson_id", v.lesson_id}, {"title", v.title}, {"questions", questions},
            {"score", v.score}, {"answered", v.answered}, {"finished", v.finished}};
}

ApiResponse reply(int status, const json& body) {
    auto r = json_response(status, body);
    r.headers.emplace_back("Cache-Control", "no-store");
    return r;
}

}  // namespace

void register_quiz_routes(Router& router, std::shared_ptr<services::QuizService> service) {
    router.add(Route{Method::Post, "/api/v1/lessons/{id}/quiz", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         const json body = request.body.empty() ? json::object() : json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         const int count = body.contains("count") && body["count"].is_number_integer() ? body["count"].get<int>() : 5;
                         auto quiz = service->start(id, count, request.server_stop);
                         if (!quiz) return error_response(quiz.error(), request.request_id);
                         return reply(201, quiz_json(*quiz));
                     },
                     {"application/json"}});
    router.add(Route{Method::Get, "/api/v1/quizzes/{id}", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!services::QuizService::is_quiz_id(id)) return error_response(404, "not_found", "no such quiz", false, request.request_id);
                         auto quiz = service->get(id);
                         if (!quiz) return error_response(quiz.error(), request.request_id);
                         return reply(200, quiz_json(*quiz));
                     }});
    router.add(Route{Method::Post, "/api/v1/quizzes/{id}/answer", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!services::QuizService::is_quiz_id(id)) return error_response(404, "not_found", "no such quiz", false, request.request_id);
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("index") || !body["index"].is_number_integer() || !body.contains("choice") ||
                             !body["choice"].is_number_integer()) {
                             return error_response(400, "invalid_argument", "send {\"index\": 0, \"choice\": 2}", false, request.request_id);
                         }
                         auto quiz = service->answer(id, body["index"].get<int>(), body["choice"].get<int>());
                         if (!quiz) return error_response(quiz.error(), request.request_id);
                         return reply(200, quiz_json(*quiz));
                     },
                     {"application/json"}});
}

}  // namespace podclass::api
