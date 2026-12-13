#include <ctime>
#include "api/listening_routes.hpp"

#include "services/lesson_prompt.hpp"
#include "util/ids.hpp"
#include "util/text.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;
using storage::ItemKind;

ApiResponse bad(const ApiRequest& request, const std::string& message) {
    return error_response(400, "invalid_argument", message, false, request.request_id);
}

ApiResponse unknown_item(const ApiRequest& request) {
    return error_response(404, "not_found", "no such lesson, podcast or session", false, request.request_id);
}

bool id_matches_kind(ItemKind kind, const std::string& id) {
    switch (kind) {
        case ItemKind::Lesson: return util::is_lesson_id(id);
        case ItemKind::Podcast: return util::is_podcast_id(id);
        case ItemKind::Session: return util::is_session_id(id);
    }
    return false;
}

bool int_field(const json& body, const char* name, int& out) {
    const auto it = body.find(name);
    if (it == body.end() || it->is_null()) return true;  // missing = 0
    if (!it->is_number_integer()) return false;
    const auto v = it->get<long long>();
    if (v < 0 || v > 2'000'000'000LL) return false;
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

json position_json(const storage::ListenPosition& p) { return {{"part", p.part}, {"segment", p.segment}, {"offset_ms", p.offset_ms}}; }

json progress_json(const std::optional<storage::Progress>& p) {
    if (!p) return nullptr;
    json out = position_json(p->position);
    out["completed"] = p->completed;
    out["updated_at"] = p->updated_at;
    return out;
}

json bookmark_json(const storage::Bookmark& b) {
    json out = position_json(b.position);
    out["id"] = b.id;
    out["kind"] = std::string(storage::to_string(b.kind));
    out["item_id"] = b.item_id;
    out["note"] = b.note;
    out["created_at"] = b.created_at;
    return out;
}

// Reads part/segment/offset_ms and checks the position exists in the item. nullopt + response on any problem.
std::optional<ApiResponse> read_position(const ApiRequest& request, const json& body, storage::IListeningRepository& repo,
                                         ItemKind kind, const std::string& id, storage::ListenPosition& out) {
    if (!int_field(body, "part", out.part) || !int_field(body, "segment", out.segment) ||
        !int_field(body, "offset_ms", out.offset_ms)) {
        return bad(request, "part, segment and offset_ms must be whole numbers from 0");
    }
    auto shape = repo.item_shape(kind, id);
    if (!shape) return error_response(shape.error(), request.request_id);
    if (!shape->has_value()) return unknown_item(request);
    const auto& parts = **shape;
    if (static_cast<std::size_t>(out.part) >= parts.size()) {
        return bad(request, "this item has " + std::to_string(parts.size()) + " part(s); part " + std::to_string(out.part) + " does not exist");
    }
    const int units = parts[static_cast<std::size_t>(out.part)];
    if (out.segment >= std::max(units, 1)) {
        return bad(request, "that part has " + std::to_string(units) + " segment(s); segment " + std::to_string(out.segment) + " does not exist");
    }
    return std::nullopt;
}

}  // namespace

void register_listening_routes(Router& router, std::shared_ptr<storage::IListeningRepository> repository,
                               std::shared_ptr<services::SessionService> sessions) {
    router.add(Route{Method::Get, "/api/v1/library", [repository](const ApiRequest& request) {
                         storage::LibraryQuery query;
                         if (!query_int(request, "limit", 20, query.limit) || !query_int(request, "offset", 0, query.offset) ||
                             query.limit < 1 || query.offset < 0) {
                             return bad(request, "limit and offset must be whole numbers (limit at least 1)");
                         }
                         if (const auto it = request.query.find("q"); it != request.query.end()) {
                             query.text = std::string(text::trim(it->second));
                             if (services::count_characters(query.text) > 100) return bad(request, "q may be at most 100 characters");
                         }
                         if (const auto it = request.query.find("kind"); it != request.query.end() && !it->second.empty()) {
                             query.kind = storage::item_kind_from(it->second);
                             if (!query.kind) return bad(request, "kind must be lesson, podcast or session");
                         }
                         if (const auto it = request.query.find("filter"); it != request.query.end() && !it->second.empty()) {
                             if (it->second != "in_progress") return bad(request, "filter must be in_progress");
                             query.in_progress = true;
                         }
                         auto items = repository->list_library(query);
                         if (!items) return error_response(items.error(), request.request_id);
                         json list = json::array();
                         for (const auto& i : *items) {
                             list.push_back({{"kind", std::string(storage::to_string(i.kind))},
                                             {"id", i.id},
                                             {"title", i.title},
                                             {"language", i.language},
                                             {"status", i.status},
                                             {"created_at", i.created_at},
                                             {"duration_ms", i.duration_ms},
                                             {"parts", i.part_count},
                                             {"bookmarks", i.bookmark_count},
                                             {"progress", progress_json(i.progress)}});
                         }
                         return json_response(200, {{"items", list}});
                     }});

    router.add(Route{Method::Get, "/api/v1/progress/{kind}/{id}", [repository](const ApiRequest& request) {
                         const auto kind = storage::item_kind_from(request.path_params.at("kind"));
                         const auto& id = request.path_params.at("id");
                         if (!kind || !id_matches_kind(*kind, id)) return unknown_item(request);
                         auto shape = repository->item_shape(*kind, id);
                         if (!shape) return error_response(shape.error(), request.request_id);
                         if (!shape->has_value()) return unknown_item(request);
                         auto progress = repository->get_progress(*kind, id);
                         if (!progress) return error_response(progress.error(), request.request_id);
                         return json_response(200, {{"progress", progress_json(*progress)}});
                     }});

    router.add(Route{Method::Put, "/api/v1/progress/{kind}/{id}", [repository, sessions](const ApiRequest& request) {
                         const auto kind = storage::item_kind_from(request.path_params.at("kind"));
                         const auto& id = request.path_params.at("id");
                         if (!kind || !id_matches_kind(*kind, id)) return unknown_item(request);
                         const json body = json::parse(request.body, nullptr, /*allow_exceptions=*/false);
                         if (!body.is_object()) return bad(request, "the body must be a JSON object");
                         bool completed = false;
                         if (const auto it = body.find("completed"); it != body.end() && !it->is_null()) {
                             if (!it->is_boolean()) return bad(request, "completed must be true or false");
                             completed = it->get<bool>();
                         }
                         storage::ListenPosition position;
                         if (auto refused = read_position(request, body, *repository, *kind, id, position)) return *refused;
                         if (auto saved = repository->save_progress(*kind, id, position, completed); !saved) {
                             return error_response(saved.error(), request.request_id);
                         }
                         if (*kind == ItemKind::Session && sessions) (void)sessions->set_playing_part(id, position.part);
                         auto stored = repository->get_progress(*kind, id);
                         if (!stored) return error_response(stored.error(), request.request_id);
                         return json_response(200, {{"progress", progress_json(*stored)}});
                     }});

    router.add(Route{Method::Post, "/api/v1/bookmarks", [repository](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, /*allow_exceptions=*/false);
                         if (!body.is_object()) return bad(request, "the body must be a JSON object");
                         storage::NewBookmark bookmark;
                         const auto kind_it = body.find("kind");
                         const auto id_it = body.find("id");
                         if (kind_it == body.end() || !kind_it->is_string() || id_it == body.end() || !id_it->is_string()) {
                             return bad(request, "kind and id are required strings");
                         }
                         const auto kind = storage::item_kind_from(kind_it->get<std::string>());
                         bookmark.item_id = id_it->get<std::string>();
                         if (!kind) return bad(request, "kind must be lesson, podcast or session");
                         bookmark.kind = *kind;
                         if (!id_matches_kind(*kind, bookmark.item_id)) return unknown_item(request);
                         if (const auto it = body.find("note"); it != body.end() && !it->is_null()) {
                             if (!it->is_string()) return bad(request, "note must be a string");
                             bookmark.note = std::string(text::trim(it->get<std::string>()));
                             if (services::count_characters(bookmark.note) > storage::kMaxBookmarkNoteCharacters) {
                                 return bad(request, "note may be at most " + std::to_string(storage::kMaxBookmarkNoteCharacters) + " characters");
                             }
                         }
                         if (auto refused = read_position(request, body, *repository, *kind, bookmark.item_id, bookmark.position)) return *refused;
                         auto id = repository->add_bookmark(bookmark);
                         if (!id) return error_response(id.error(), request.request_id);
                         json out = position_json(bookmark.position);
                         out["id"] = *id;
                         out["kind"] = std::string(storage::to_string(bookmark.kind));
                         out["item_id"] = bookmark.item_id;
                         out["note"] = bookmark.note;
                         // The same shape as the list entries (the web app's parser requires it). Seconds, like the stored value.
                         out["created_at"] = static_cast<std::int64_t>(std::time(nullptr));
                         return json_response(201, out);
                     }});

    router.add(Route{Method::Get, "/api/v1/bookmarks", [repository](const ApiRequest& request) {
                         const auto kind_it = request.query.find("kind");
                         const auto id_it = request.query.find("id");
                         if (kind_it == request.query.end() || id_it == request.query.end()) return bad(request, "kind and id are required");
                         const auto kind = storage::item_kind_from(kind_it->second);
                         if (!kind) return bad(request, "kind must be lesson, podcast or session");
                         if (!id_matches_kind(*kind, id_it->second)) return unknown_item(request);
                         auto list = repository->list_bookmarks(*kind, id_it->second);
                         if (!list) return error_response(list.error(), request.request_id);
                         json out = json::array();
                         for (const auto& b : *list) out.push_back(bookmark_json(b));
                         return json_response(200, {{"bookmarks", out}});
                     }});

    router.add(Route{Method::Delete, "/api/v1/bookmarks/{id}", [repository](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (id.size() != 19 || id.rfind("bm_", 0) != 0) {
                             return error_response(404, "not_found", "no such bookmark", false, request.request_id);
                         }
                         auto done = repository->remove_bookmark(id);
                         if (!done) return error_response(done.error(), request.request_id);
                         return json_response(200, {{"deleted", id}});
                     }});
}

}  // namespace podclass::api
