#include "api/own_voice_routes.hpp"

#include "domain/languages.hpp"
#include "services/lesson_prompt.hpp"
#include "util/base64.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;

constexpr std::size_t kMaxBody = 6U * 1024U * 1024U;  // two recordings of up to 60 s, as base64 text

json voice_json(const storage::OwnVoiceRecord& r) {
    return {{"id", r.id}, {"name", r.name}, {"language", r.language}, {"created_at", r.created_at}, {"sample_ms", r.sample_ms}};
}

}  // namespace

void register_own_voice_routes(Router& router, std::shared_ptr<services::OwnVoiceService> service,
                               std::shared_ptr<providers::clone::CloneTtsEngine> clone) {
    router.add(Route{Method::Get, "/api/v1/own-voices", [service, clone](const ApiRequest& request) {
                         json voices = json::array();
                         for (const auto& r : service->list(request.user_id)) voices.push_back(voice_json(r));
                         json languages = json::array();
                         bool ready = false;
                         if (clone && clone->ready()) {
                             ready = true;
                             for (const auto& l : Languages::all()) {
                                 if (l.code != "hinglish" && l.code != "ar-eg" && clone->can_clone(std::string(l.code))) languages.push_back(l.code);
                             }
                         }
                         auto r = json_response(200, {{"addon_ready", ready}, {"addon_languages", languages}, {"voices", voices},
                                                      {"max_per_person", services::OwnVoiceService::kMaxPerPerson}});
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});

    router.add(Route{Method::Get, "/api/v1/own-voices/consent", [](const ApiRequest& request) {
                         const auto it = request.query.find("name");
                         const std::string name = it == request.query.end() ? "" : it->second;
                         if (name.empty() || services::count_characters(name) > 40) {
                             return error_response(400, "invalid_argument", "give a name of 1 to 40 characters", false, request.request_id);
                         }
                         return json_response(200, {{"statement", services::OwnVoiceService::consent_statement(name)}});
                     }});

    router.add(Route{Method::Post, "/api/v1/own-voices",
                     [service](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object()) return error_response(400, "invalid_argument", "the body must be a JSON object", false, request.request_id);
                         const auto text = [&](const char* key) { return body.contains(key) && body[key].is_string() ? body[key].get<std::string>() : std::string{}; };
                         services::OwnVoiceRequest in;
                         in.name = text("name");
                         in.language = text("language");
                         in.reference_text = text("reference_text");
                         in.consent_text = text("consent_text");
                         if (!util::base64_decode(text("sample_wav"), in.sample_wav) || !util::base64_decode(text("consent_wav"), in.consent_wav)) {
                             return error_response(400, "invalid_argument", "the recordings must be base64 WAV data", false, request.request_id);
                         }
                         auto created = service->create(request.user_id, in);
                         if (!created) return error_response(created.error(), request.request_id);
                         auto r = json_response(201, voice_json(*created));
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     },
                     {"application/json"}, kMaxBody});

    router.add(Route{Method::Get, "/api/v1/own-voices/{id}/sample", [service](const ApiRequest& request) {
                         auto wav = service->sample_wav(request.user_id, request.path_params.at("id"));
                         if (!wav) return error_response(wav.error(), request.request_id);
                         ApiResponse r;
                         r.content_type = "audio/wav";
                         r.body = std::move(*wav);
                         r.headers.emplace_back("Cache-Control", "private, no-store");
                         return r;
                     }});

    router.add(Route{Method::Delete, "/api/v1/own-voices/{id}", [service](const ApiRequest& request) {
                         auto done = service->remove(request.user_id, request.path_params.at("id"));
                         if (!done) return error_response(done.error(), request.request_id);
                         ApiResponse r;
                         r.status = 204;
                         return r;
                     }});
}

}  // namespace podclass::api
