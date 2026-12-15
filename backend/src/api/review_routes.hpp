// review_routes.hpp - spaced review API.
//   POST /api/v1/lessons/{id}/review-cards      make cards from a lesson          -> {"added","due"}
//   GET  /api/v1/review/due?limit=N             cards due now                     -> {"cards":[...]}
//   POST /api/v1/review/cards/{id}/grade        {"grade":"again|hard|good|easy"}  -> the updated card
//   GET  /api/v1/review/summary                 mastery overview
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/review_service.hpp"

namespace podclass::api {

void register_review_routes(Router& router, std::shared_ptr<services::ReviewService> review);

}  // namespace podclass::api
