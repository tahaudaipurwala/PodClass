// quiz_routes.hpp - multiple-choice quizzes (services/quiz_service.hpp).
//
//   POST /api/v1/lessons/{id}/quiz     {"count": 3..10}                  -> 201 quiz (questions and options only)
//   GET  /api/v1/quizzes/{id}                                            -> 200 quiz so far
//   POST /api/v1/quizzes/{id}/answer   {"index": n, "choice": 0..3|-1}   -> 200 quiz, that question now marked and explained
//                                       (-1 = skipped or out of time: counts as wrong)
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/quiz_service.hpp"

namespace podclass::api {

void register_quiz_routes(Router& router, std::shared_ptr<services::QuizService> service);

}  // namespace podclass::api
