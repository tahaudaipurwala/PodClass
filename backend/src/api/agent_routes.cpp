#include "api/agent_routes.hpp"

#include <algorithm>
#include <cctype>

namespace podclass::api {
namespace {

using nlohmann::json;

bool is_agent_id(const std::string& id) {
    return id.size() == 20 && id.starts_with("agt_") &&
           std::all_of(id.begin() + 4, id.end(), [](unsigned char c) { return std::isxdigit(c) != 0 && !std::isupper(c); });
}

json event_json(const services::AgentEvent& e) { return {{"kind", e.kind}, {"text", e.text}, {"data", e.data}}; }

ApiResponse snapshot_response(const services::AgentSnapshot& s) {
    json events = json::array();
    for (const auto& e : s.events) events.push_back(event_json(e));
    json body = {{"id", s.id}, {"state", s.state}, {"events", events}, {"pending", s.pending ? event_json(*s.pending) : json(nullptr)}};
    auto response = json_response(200, body);
    response.headers.emplace_back("Cache-Control", "no-store");
    return response;
}

}  // namespace

void register_agent_routes(Router& router, std::shared_ptr<services::AgentService> agent) {
    router.add(Route{Method::Get, "/api/v1/agent/tools", [](const ApiRequest&) {
                         return json_response(200, {{"tools", services::AgentService::tool_catalogue()}});
                     }});
    router.add(Route{Method::Post, "/api/v1/agent/conversations", [agent](const ApiRequest& request) {
                         auto id = agent->create();
                         if (!id) return error_response(id.error(), request.request_id);
                         return json_response(201, {{"id", *id}});
                     }});
    router.add(Route{Method::Get, "/api/v1/agent/conversations/{id}", [agent](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!is_agent_id(id)) return error_response(404, "not_found", "no such conversation", false, request.request_id);
                         auto s = agent->get(id);
                         if (!s) return error_response(s.error(), request.request_id);
                         return snapshot_response(*s);
                     }});
    router.add(Route{Method::Post, "/api/v1/agent/conversations/{id}/messages", [agent](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!is_agent_id(id)) return error_response(404, "not_found", "no such conversation", false, request.request_id);
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("text") || !body["text"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"text\": \"...\"}", false, request.request_id);
                         }
                         auto s = agent->send(id, body["text"].get<std::string>(), request.server_stop);
                         if (!s) return error_response(s.error(), request.request_id);
                         return snapshot_response(*s);
                     }});
    router.add(Route{Method::Post, "/api/v1/agent/conversations/{id}/decision", [agent](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!is_agent_id(id)) return error_response(404, "not_found", "no such conversation", false, request.request_id);
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("approve") || !body["approve"].is_boolean()) {
                             return error_response(400, "invalid_argument", "send {\"approve\": true|false}", false, request.request_id);
                         }
                         auto s = agent->decide(id, body["approve"].get<bool>(), request.server_stop);
                         if (!s) return error_response(s.error(), request.request_id);
                         return snapshot_response(*s);
                     }});
}

}  // namespace podclass::api
