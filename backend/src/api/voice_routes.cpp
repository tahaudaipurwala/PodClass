#include "api/voice_routes.hpp"

#include <utility>

#include "domain/languages.hpp"
#include "domain/voice.hpp"

namespace podclass::api {

void register_voice_routes(Router& router, std::function<bool(const std::string&)> speaks,
                           std::shared_ptr<services::VoicePreviewService> previews,
                           std::function<bool(const std::string&)> has_engine) {
    const auto voice_ready = [speaks, has_engine](const Voice& v) {
        return speaks(std::string(v.language)) && (!has_engine || has_engine(std::string(v.engine)));
    };
    router.add(Route{Method::Get, "/api/v1/languages", [voice_ready](const ApiRequest&) {
                         nlohmann::json languages = nlohmann::json::array();
                         for (const auto& l : Languages::all()) {
                             nlohmann::json voices = nlohmann::json::array();
                             bool speech = false;
                             const auto speech_code = VoiceLibrary::speech_language(l.code);
                             for (const auto& v : VoiceLibrary::all()) {
                                 if (v.language != speech_code) continue;
                                 const bool ready = voice_ready(v);
                                 speech = speech || ready;
                                 voices.push_back({{"id", v.id}, {"name", v.name}, {"description", v.description}, {"available", ready}});
                             }
                             languages.push_back({{"code", l.code},
                                                  {"name", l.english_name},
                                                  {"native_name", l.native_name},
                                                  {"region", l.region},
                                                  {"rtl", l.rtl},
                                                  {"speech", speech},
                                                  {"has_voice_pack", !voices.empty()},
                                                  {"voices", voices},
                                                  {"note", l.note}});
                         }
                         auto response = json_response(200, {{"languages", languages}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/voices/{id}/preview", [previews](const ApiRequest& request) {
                         const auto& id = request.path_params.at("id");
                         if (VoiceLibrary::find(id) == nullptr) {  // unknown ids never reach the engine
                             return error_response(404, "not_found", "no such voice", false, request.request_id);
                         }
                         if (!previews) {
                             return error_response(502, "provider_unavailable",
                                                   "no speech model is installed on this server", true,
                                                   request.request_id);
                         }
                         auto result = previews->preview(id, request.server_stop);
                         if (!result) {
                             return error_response(result.error(), request.request_id);
                         }
                         auto response = json_response(
                             200, {{"voice", id},
                                   {"audio_url", "/api/v1/audio/" + result->audio_hash + ".wav"},
                                   {"duration_ms", result->duration_ms}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/voices", [voice_ready](const ApiRequest&) {
                         nlohmann::json voices = nlohmann::json::array();
                         for (const auto& v : VoiceLibrary::all()) {
                             voices.push_back({{"id", v.id},
                                               {"name", v.name},
                                               {"language", v.language},
                                               {"description", v.description},
                                               {"default_speed", v.default_speed},
                                               {"engine", v.engine},
                                               {"available", voice_ready(v)}});
                         }
                         nlohmann::json defaults = nlohmann::json::object();
                         for (const auto& l : Languages::all()) {
                             if (const auto* d = VoiceLibrary::default_for(l.code)) defaults[std::string(l.code)] = d->id;
                         }
                         auto response = json_response(200, {{"voices", voices}, {"default_voice", defaults}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});
}

}  // namespace podclass::api
