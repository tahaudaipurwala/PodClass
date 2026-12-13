// listening_routes.hpp - the library, where the listener left off, and bookmarks (Module I).
//
//   GET    /api/v1/library?q=&kind=lesson|podcast|session&filter=in_progress&limit=&offset=
//          -> {"items":[{kind,id,title,language,status,created_at,duration_ms,parts,bookmarks,progress|null}]}
//             newest first; filter=in_progress = unfinished items, most recently listened first. Lessons that are
//             parts of a session are not listed; the session is.
//   GET    /api/v1/progress/{kind}/{id}   -> {"progress": {part,segment,offset_ms,completed,updated_at} | null}
//   PUT    /api/v1/progress/{kind}/{id}   {"part","segment","offset_ms","completed"} -> 200 (also moves a session's
//                                          listener position, which opens the gate for writing the next part)
//   POST   /api/v1/bookmarks              {"kind","id","part","segment","offset_ms","note"} -> 201 {"id",...}
//   GET    /api/v1/bookmarks?kind=&id=    -> {"bookmarks":[...]} oldest first
//   DELETE /api/v1/bookmarks/{bookmark_id} -> 200 / 404
// A position must exist: part < parts and segment < the part's segments (or 0 while the part is empty).
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/session_service.hpp"
#include "storage/listening_repository.hpp"

namespace podclass::api {

// `sessions` may be null (progress for a session is then saved without moving the writing gate).
void register_listening_routes(Router& router, std::shared_ptr<storage::IListeningRepository> repository,
                               std::shared_ptr<services::SessionService> sessions);

}  // namespace podclass::api
