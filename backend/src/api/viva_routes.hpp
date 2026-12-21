// viva_routes.hpp - practise a lesson by being asked (services/viva_service.hpp).
//
//   POST /api/v1/lessons/{id}/viva      {"count": 3..8}                     -> 201 exam (questions only)
//   GET  /api/v1/vivas/{id}                                                 -> 200 exam so far
//   POST /api/v1/vivas/{id}/answer      {"index": n, "answer": "..."}       -> 200 exam with that question graded
//   POST /api/v1/lessons/{id}/socratic  {"history": [{"role","text"}, ...]} -> 200 {question, hint_level, understood, wrap_up}
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/viva_service.hpp"

namespace podclass::api {

void register_viva_routes(Router& router, std::shared_ptr<services::VivaService> service);

}  // namespace podclass::api
