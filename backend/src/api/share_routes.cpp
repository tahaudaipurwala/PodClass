#include "api/share_routes.hpp"

#include "api/audio_routes.hpp"
#include "util/ids.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

ApiResponse not_found(const ApiRequest& request) {
    return error_response(404, "not_found", "this link does not work (it may have been turned off)", false, request.request_id);
}

}  // namespace

void register_share_routes(Router& router, std::shared_ptr<services::ShareStore> shares,
                           std::shared_ptr<storage::ILessonRepository> lessons,
                           std::shared_ptr<storage::AudioStore> audio) {
    router.add(Route{Method::Post, "/api/v1/lessons/{id}/share", [shares, lessons](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         auto record = lessons->get(id);
                         if (!record) return error_response(record.error(), request.request_id);
                         if (record->status != storage::LessonStatus::Completed) {
                             return error_response(409, "conflict", "only a finished lesson can be shared", false, request.request_id);
                         }
                         const auto token = shares->share(id);
                         if (token.empty()) return error_response(503, "unavailable", "the link could not be made", true, request.request_id);
                         auto response = json_response(200, {{"shared", true}, {"token", token}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/lessons/{id}/share", [shares](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         const auto token = shares->token_for(id);
                         auto response = token ? json_response(200, {{"shared", true}, {"token", *token}}) : json_response(200, {{"shared", false}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Delete, "/api/v1/lessons/{id}/share", [shares](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (!util::is_lesson_id(id)) return error_response(404, "not_found", "no such lesson", false, request.request_id);
                         if (shares->revoke(id) == services::ShareStore::Revoke::SaveFailed) {
                             return error_response(503, "unavailable", "sharing could not be turned off just now; the link still works. Try again.", true, request.request_id);
                         }
                         return json_response(200, {{"shared", false}});
                     }});

    router.add(Route{Method::Get, "/api/v1/shared/{token}", [shares, lessons](const ApiRequest& request) {
                         const auto lesson_id = shares->lesson_for(request.path_params.at("token"));
                         if (!lesson_id) return not_found(request);
                         auto record = lessons->get(*lesson_id);
                         if (!record || record->status != storage::LessonStatus::Completed) return not_found(request);
                         const auto& token = request.path_params.at("token");
                         json parts = json::array();
                         for (const auto& s : record->segments) {
                             parts.push_back({{"index", s.index},
                                              {"display_text", s.display_text},
                                              {"audio_url", s.audio_hash.empty() ? json(nullptr)
                                                                                 : json("/api/v1/shared/" + token + "/audio/" + std::to_string(s.index))},
                                              {"duration_ms", s.duration_ms}});
                         }
                         auto response = json_response(200, {{"title", record->title}, {"language", record->language}, {"level", record->level}, {"parts", parts}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         response.headers.emplace_back("Referrer-Policy", "no-referrer");
                         response.headers.emplace_back("X-Robots-Tag", "noindex");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/shared/{token}/audio/{n}", [shares, lessons, audio](const ApiRequest& request) {
                         const auto lesson_id = shares->lesson_for(request.path_params.at("token"));
                         if (!lesson_id) return not_found(request);
                         auto record = lessons->get(*lesson_id);
                         if (!record || record->status != storage::LessonStatus::Completed) return not_found(request);
                         const auto& n = request.path_params.at("n");
                         if (n.empty() || n.size() > 4 || n.find_first_not_of("0123456789") != std::string::npos) return not_found(request);
                         const int index = std::stoi(n);
                         for (const auto& s : record->segments) {
                             if (s.index == index && !s.audio_hash.empty()) {
                                 // The address holds the token, so it must not be kept by caches after sharing stops.
                                 auto response = serve_wav(audio, s.audio_hash, request);
                                 for (auto& h : response.headers) {
                                     if (h.first == "Cache-Control") h.second = "private, no-store";
                                 }
                                 return response;
                             }
                         }
                         return not_found(request);
                     }});
}

}  // namespace podclass::api
