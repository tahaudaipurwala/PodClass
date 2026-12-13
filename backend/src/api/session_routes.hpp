// session_routes.hpp - long-form listening sessions (Module H).
//
//   POST /api/v1/sessions              {"notes","language","level","voice","minutes"} -> 202 {"id",...}
//   GET  /api/v1/sessions              ?limit=20&offset=0 -> newest first
//   GET  /api/v1/sessions/{id}         -> the outline with each part's status and lesson id (poll while running)
//   POST /api/v1/sessions/{id}/cancel  -> 202
//   POST /api/v1/sessions/{id}/resume  -> 202 (a failed or cancelled session that has an outline)
//   PUT  /api/v1/sessions/{id}/position {"part": n} -> 200; tells the server where the listener is, which opens
//                                         the gate for writing the next part
//   (DELETE /api/v1/sessions/{id} lives in library_routes.hpp: it also removes the part lessons and their audio)
// Each ready part is an ordinary lesson: GET /api/v1/lessons/{lesson_id} gives its segments and audio.
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/session_service.hpp"
#include "storage/session_repository.hpp"

namespace podclass::api {

[[nodiscard]] nlohmann::json session_to_json(const storage::SessionRecord& record);

void register_session_routes(Router& router, std::shared_ptr<services::SessionService> service,
                             std::shared_ptr<storage::ISessionRepository> repository);

}  // namespace podclass::api
