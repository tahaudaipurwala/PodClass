#include "api/live_routes.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

std::string str(const json& o, const char* key, std::string fallback) {
    return o.contains(key) && o[key].is_string() ? o[key].get<std::string>() : std::move(fallback);
}

}  // namespace

void register_live_routes(Router& router, std::shared_ptr<services::LiveService> service) {
    router.add(Route{Method::Get, "/api/v1/live/characters", [](const ApiRequest&) {
                         json list = json::array();
                         for (const auto& c : services::LiveService::characters()) {
                             list.push_back({{"id", c.id}, {"name", c.name}, {"tagline", c.tagline}});
                         }
                         return json_response(200, {{"characters", list}});
                     }});
    router.add(Route{Method::Post, "/api/v1/live/turn", [service](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         services::LiveRequest in;
                         in.character = str(body, "character", "");
                         in.language = str(body, "language", "en");
                         in.native_language = str(body, "native_language", "en");
                         in.mode = str(body, "mode", "chat");
                         in.level = str(body, "level", "beginner");
                         in.voice = str(body, "voice", "");
                         in.text = str(body, "text", "");
                         in.speak = !(body.contains("speak") && body["speak"].is_boolean() && !body["speak"].get<bool>());
                         if (body.contains("history")) {
                             if (!body["history"].is_array()) return error_response(400, "invalid_argument", "history must be a list", false, request.request_id);
                             for (const auto& t : body["history"]) {
                                 if (!t.is_object() || !t.contains("role") || !t["role"].is_string() || !t.contains("text") || !t["text"].is_string()) {
                                     return error_response(400, "invalid_argument", "each turn needs role and text", false, request.request_id);
                                 }
                                 in.history.push_back({t["role"].get<std::string>(), t["text"].get<std::string>()});
                             }
                         }
                         auto r = service->turn(in, request.server_stop);
                         if (!r) return error_response(r.error(), request.request_id);
                         json out = {{"say", r->say}, {"explain", r->explain}, {"correction", r->correction}, {"duration_ms", r->duration_ms},
                                     {"voice", r->voice}, {"note", r->note}, {"timings_ms", {{"llm", r->llm_ms}, {"tts", r->tts_ms}}},
                                     {"audio_url", r->audio_hash.empty() ? json(nullptr) : json("/api/v1/audio/" + r->audio_hash + ".wav")}};
                         auto response = json_response(200, out);
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     },
                     {"application/json"}});
    // The voice for an answer that was already sent as text. Own route so a slow or limited cloud voice never delays the words.
    router.add(Route{Method::Post, "/api/v1/live/speak", [service](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         services::LiveRequest in;
                         in.character = str(body, "character", "");
                         in.language = str(body, "language", "en");
                         in.voice = str(body, "voice", "");
                         auto r = service->speak(in, str(body, "text", ""), request.server_stop);
                         if (!r) return error_response(r.error(), request.request_id);
                         json out = {{"duration_ms", r->duration_ms}, {"voice", r->voice}, {"note", r->note}, {"timings_ms", {{"tts", r->tts_ms}}},
                                     {"audio_url", r->audio_hash.empty() ? json(nullptr) : json("/api/v1/audio/" + r->audio_hash + ".wav")}};
                         auto response = json_response(200, out);
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     },
                     {"application/json"}});
}

}  // namespace podclass::api
