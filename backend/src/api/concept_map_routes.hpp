// concept_map_routes.hpp - GET /api/v1/lessons/{id}/concept-map[?refresh=1] -> {lesson_id, title, nodes[], edges[]}
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/concept_map_service.hpp"

namespace podclass::api {

void register_concept_map_routes(Router& router, std::shared_ptr<services::ConceptMapService> service);

}  // namespace podclass::api
