// review_routes.hpp - spaced review API.
//   POST /api/v1/lessons/{id}/review-cards      make cards from a lesson          -> {"added","due"}
//   GET  /api/v1/review/due?limit=N             cards due now                     -> {"cards":[...]}
//   POST /api/v1/review/cards/{id}/grade        {"grade":"again|hard|good|easy"}  -> the updated card
//   GET  /api/v1/review/summary                 mastery overview
//   POST /api/v1/review/episode                 spoken revision of the cards you are about to forget -> 202 {"lesson_id"}
#pragma once

#include <functional>
#include <memory>

#include "api/router.hpp"
#include "services/review_service.hpp"

namespace podclass::api {

// Starts a lesson from (notes, brief); returns the new lesson id. Used for revision episodes.
using EpisodeStarter = std::function<Result<std::string>(const std::string& notes, const std::string& brief)>;

void register_review_routes(Router& router, std::shared_ptr<services::ReviewService> review, EpisodeStarter start_episode);

}  // namespace podclass::api
