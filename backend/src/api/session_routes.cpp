#include "api/session_routes.hpp"

#include "util/ids.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

ApiResponse not_found(const ApiRequest& request) {
    return error_response(404, "not_found", "no such session", false, request.request_id);
}

bool optional_string(const json& body, const char* name, std::string& out) {
    const auto it = body.find(name);
    if (it == body.end() || it->is_null()) return true;
    if (!it->is_string()) return false;
    out = it->get<std::string>();
    return true;
}

bool optional_int(const json& body, const char* name, int& out) {
    const auto it = body.find(name);
    if (it == body.end() || it->is_null()) return true;
    if (!it->is_number_integer()) return false;
    const auto v = it->get<long long>();
    if (v < 0 || v > 100000) return false;
    out = static_cast<int>(v);
    return true;
}

bool query_int(const ApiRequest& request, const char* name, int fallback, int& out) {
    const auto it = request.query.find(name);
    if (it == request.query.end()) {
        out = fallback;
        return true;
    }
    try {
        std::size_t used = 0;
        out = std::stoi(it->second, &used);
        return used == it->second.size();
    } catch (const std::exception&) {
        return false;
    }
}

}  // namespace

json session_to_json(const storage::SessionRecord& r) {
    json parts = json::array();
    int planned = 0;
    int index = 0;
    for (const auto& p : r.parts) {
        planned += p.minutes;
        parts.push_back({{"index", index++},
                         {"title", p.title},
                         {"focus", p.focus},
                         {"minutes", p.minutes},
                         {"status", std::string(storage::to_string(p.status))},
                         {"lesson_id", p.lesson_id.empty() ? json(nullptr) : json(p.lesson_id)}});
    }
    json error = nullptr;
    if (r.status == storage::SessionStatus::Failed) error = {{"code", r.error_code}, {"message", r.error_message}};
    return {{"id", r.id},
            {"status", std::string(storage::to_string(r.status))},
            {"title", r.title},
            {"language", r.language},
            {"level", r.level},
            {"voice", r.voice},
            {"minutes", r.target_minutes},
            {"planned_minutes", planned},
            {"playing_part", r.playing_part},
            {"parts", parts},
            {"error", error},
            {"created_at", r.created_at},
            {"updated_at", r.updated_at}};
}

void register_session_routes(Router& router, std::shared_ptr<services::SessionService> service,
                             std::shared_ptr<storage::ISessionRepository> repository) {
    router.add(Route{Method::Post, "/api/v1/sessions", [service](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, /*allow_exceptions=*/false);
                         if (!body.is_object()) {
                             return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         }
                         services::SessionRequest session;
                         const bool good = optional_string(body, "notes", session.notes) &&
                                           optional_string(body, "language", session.language) &&
                                           optional_string(body, "level", session.level) &&
                                           optional_string(body, "voice", session.voice) &&
                                           optional_int(body, "minutes", session.target_minutes);
                         if (!good) {
                             return error_response(400, "invalid_argument",
                                                   "notes, language, level and voice must be strings and minutes a whole number",
                                                   false, request.request_id);
                         }
                         auto id = service->start(session);
                         if (!id) {
                             auto response = error_response(id.error(), request.request_id);
                             if (id.error().code == ErrorCode::RateLimited) response.headers.emplace_back("Retry-After", "5");
                             return response;
                         }
                         auto response = json_response(202, {{"id", *id}, {"status", "planning"}, {"links", {{"self", "/api/v1/sessions/" + *id}}}});
                         response.headers.emplace_back("Location", "/api/v1/sessions/" + *id);
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/sessions", [repository](const ApiRequest& request) {
                         int limit = 20;
                         int offset = 0;
                         if (!query_int(request, "limit", 20, limit) || !query_int(request, "offset", 0, offset) || limit < 1 || offset < 0) {
                             return error_response(400, "invalid_argument", "limit and offset must be whole numbers (limit at least 1)", false,
                                                   request.request_id);
                         }
                         auto list = repository->list_sessions(limit, offset);
                         if (!list) return error_response(list.error(), request.request_id);
                         json items = json::array();
                         for (const auto& s : *list) {
                             items.push_back({{"id", s.id},
                                              {"status", std::string(storage::to_string(s.status))},
                                              {"title", s.title},
                                              {"language", s.language},
                                              {"minutes", s.target_minutes},
                                              {"parts", s.part_count},
                                              {"parts_ready", s.parts_ready},
                                              {"created_at", s.created_at}});
                         }
                         return json_response(200, {{"sessions", items}});
                     }});

    router.add(Route{Method::Get, "/api/v1/sessions/{id}", [repository](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_session_id(id)) return not_found(request);
                         auto record = repository->get_session(id);
                         if (!record) return error_response(record.error(), request.request_id);
                         return json_response(200, session_to_json(*record));
                     }});

    router.add(Route{Method::Post, "/api/v1/sessions/{id}/cancel", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_session_id(id)) return not_found(request);
                         auto done = service->cancel(id);
                         if (!done) return error_response(done.error(), request.request_id);
                         return json_response(202, {{"id", id}, {"status", "cancelling"}});
                     }});

    router.add(Route{Method::Post, "/api/v1/sessions/{id}/resume", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_session_id(id)) return not_found(request);
                         auto done = service->resume(id);
                         if (!done) {
                             auto response = error_response(done.error(), request.request_id);
                             if (done.error().code == ErrorCode::RateLimited) response.headers.emplace_back("Retry-After", "5");
                             return response;
                         }
                         return json_response(202, {{"id", id}, {"status", "running"}});
                     }});

    router.add(Route{Method::Put, "/api/v1/sessions/{id}/position", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_session_id(id)) return not_found(request);
                         const json body = json::parse(request.body, nullptr, /*allow_exceptions=*/false);
                         int part = 0;
                         if (!body.is_object() || !body.contains("part") || !optional_int(body, "part", part)) {
                             return error_response(400, "invalid_argument", "send {\"part\": n} with n a whole number from 0", false,
                                                   request.request_id);
                         }
                         auto done = service->set_playing_part(id, part);
                         if (!done) return error_response(done.error(), request.request_id);
                         return json_response(200, {{"id", id}, {"part", part}});
                     }});
}

}  // namespace podclass::api
