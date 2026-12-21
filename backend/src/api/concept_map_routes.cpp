#include "api/concept_map_routes.hpp"

#include "util/ids.hpp"

namespace podclass::api {

void register_concept_map_routes(Router& router, std::shared_ptr<services::ConceptMapService> service) {
    router.add(Route{Method::Get, "/api/v1/lessons/{id}/concept-map", [service](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         const auto it = request.query.find("refresh");
                         const bool refresh = it != request.query.end() && it->second == "1";
                         auto map = service->get(id, refresh, request.server_stop);
                         if (!map) return error_response(map.error(), request.request_id);
                         nlohmann::json nodes = nlohmann::json::array(), edges = nlohmann::json::array();
                         for (const auto& n : map->nodes) nodes.push_back({{"id", n.id}, {"label", n.label}, {"summary", n.summary}});
                         for (const auto& e : map->edges) edges.push_back({{"from", e.from}, {"to", e.to}, {"label", e.label}});
                         auto response = json_response(200, {{"lesson_id", map->lesson_id}, {"title", map->title}, {"nodes", nodes}, {"edges", edges}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});
}

}  // namespace podclass::api
