#include "api/status_routes.hpp"

#include <chrono>
#include <utility>

#include "domain/error.hpp"
#include "domain/voice.hpp"
#include "providers/fallback_llm_provider.hpp"
#include "providers/switchable_llm_provider.hpp"
#include "services/explanation_engine.hpp"
#include "services/podcast_engine.hpp"
#include "util/call_log.hpp"

namespace podclass::api {

void register_status_routes(Router& router, StatusInfo info,
                            std::shared_ptr<providers::ILLMProvider> llm) {
    router.add(Route{Method::Get, "/api/v1/status", [info, llm](const ApiRequest&) {
                         nlohmann::json health = nlohmann::json::array();
                         if (const auto sw = std::dynamic_pointer_cast<providers::SwitchableLlmProvider>(llm)) {
                             if (const auto fb = std::dynamic_pointer_cast<providers::FallbackLlmProvider>(sw->inner())) {
                                 for (const auto& h : fb->health()) {
                                     health.push_back({{"name", h.name}, {"ready", h.ready}, {"cooldown_seconds", h.cooldown_seconds}, {"last_error", h.last_error}});
                                 }
                             }
                         }
                         auto response = json_response(
                             200, {{"llm", {{"providers", info.llm_providers},
                                            {"gemini_model", info.gemini_model},
                                            {"gemini_key_set", info.gemini_key_set}, {"gemini_key_kind", info.gemini_key_kind}, {"gemini_key_length", info.gemini_key_length},
                                            {"groq_key_set", info.groq_key_set}, {"health", health},
                                            {"timeout_seconds", info.llm_timeout_seconds}}},
                                   {"speech", {{"on", info.speech_on}, {"hindi", info.hindi_speech}, {"languages", info.spoken_languages}, {"cloud", info.cloud_voice}}},
                                   {"listening", {{"on", info.listening_on}, {"hindi", info.hindi_listening}, {"languages", info.heard_languages}}},
                                   {"photo_reading", info.photo_reading}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/status/calls", [](const ApiRequest&) {
                         nlohmann::json list = nlohmann::json::array();
                         for (const auto& c : util::CallLog::instance().recent()) {
                             list.push_back({{"at", c.at_ms}, {"kind", c.kind}, {"target", c.target},
                                             {"outcome", c.outcome}, {"ms", c.took_ms}});
                         }
                         auto response = json_response(200, {{"calls", list}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Get, "/api/v1/status/usage", [](const ApiRequest&) {
                         const auto [day, usage] = util::CallLog::instance().today();
                         nlohmann::json list = nlohmann::json::array();
                         for (const auto& [key, u] : usage) {
                             const auto bar = key.find('|');
                             list.push_back({{"kind", key.substr(0, bar)}, {"model", key.substr(bar + 1)}, {"used", u.used},
                                             {"limit", u.limit > 0 ? nlohmann::json(u.limit) : nlohmann::json(nullptr)},
                                             {"exhausted", u.exhausted}});
                         }
                         auto response = json_response(200, {{"day", day}, {"models", list}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});

    router.add(Route{Method::Post, "/api/v1/status/test-llm", [llm](const ApiRequest& request) {
                         providers::LlmRequest ping;
                         const auto kind = request.query.find("kind");
                         const bool longer = kind != request.query.end() && kind->second == "long";
                         const bool structured = kind != request.query.end() && kind->second == "json";
                         if (longer) {  // about as much output as a lesson: shows whether long answers are the slow part
                             ping.system_instruction = "You are a teacher. Write plain prose, no lists.";
                             ping.user_content = "Explain how a rainbow forms in about 350 words.";
                             ping.max_output_tokens = 4096;
                         } else if (structured) {  // the same kind of request a lesson makes, with a small schema
                             ping.system_instruction = "Return only JSON.";
                             ping.user_content = "Give a title and three short facts about the Moon.";
                             ping.max_output_tokens = 1024;
                             ping.response_schema = nlohmann::json{
                                 {"type", "object"},
                                 {"properties", {{"title", {{"type", "string"}}},
                                                 {"facts", {{"type", "array"}, {"items", {{"type", "string"}}}}}}},
                                 {"required", nlohmann::json::array({"title", "facts"})}};
                         } else {
                             ping.system_instruction = "You are a connectivity check. Answer in at most five words.";
                             ping.user_content = "Say hello.";
                             ping.max_output_tokens = 64;
                         }
                         const auto started = std::chrono::steady_clock::now();
                         const auto result = llm->complete(ping, request.server_stop);
                         const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                                             std::chrono::steady_clock::now() - started)
                                             .count();
                         nlohmann::json body = {{"ok", result.has_value()}, {"ms", ms}};
                         if (result) {
                             body["model"] = result->model;
                         } else {
                             body["error"] = result.error().message;  // already free of keys
                         }
                         auto response = json_response(200, body);
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     }});
}


namespace {

std::string hint_for(const Error& e) {
    const std::string& m = e.message;
    if (m.find("401") != std::string::npos || m.find("403") != std::string::npos || m.find("API key") != std::string::npos ||
        m.find("GEMINI_API_KEY") != std::string::npos) {
        return "Google refused the key. Open aistudio.google.com/apikey, open the key, press Copy key, and paste the whole value into backend/.env as GEMINI_API_KEY=... (no quotes), then restart.";
    }
    if (e.code == ErrorCode::Timeout) {
        return "Google accepted the connection but did not answer in time. If the quick step works and this one does not, the request is too heavy for the model right now: try again later or tell the developer which step it was.";
    }
    if (e.code == ErrorCode::RateLimited || m.find("429") != std::string::npos || m.find("quota") != std::string::npos) {
        return "Google's free quota or rate limit was hit. Wait a minute, or check the quota of this key at aistudio.google.com.";
    }
    if (m.find("503") != std::string::npos || m.find("high demand") != std::string::npos) {
        return "Google's model is overloaded right now. It is not a PodClass problem; the server retries and uses backup models.";
    }
    if (m.find("TLS") != std::string::npos || m.find("certificate") != std::string::npos) {
        return "A secure connection could not be made. Check the clock and any antivirus or company proxy that inspects HTTPS.";
    }
    return "See the message; it comes straight from the failing call.";
}

}  // namespace

void register_diagnose_routes(Router& router, DiagnoseDeps deps) {
    router.add(Route{Method::Post, "/api/v1/status/diagnose", [deps = std::move(deps)](const ApiRequest& request) {
        const auto it = request.query.find("step");
        const std::string step = it == request.query.end() ? "quick" : it->second;
        const auto started = std::chrono::steady_clock::now();
        bool ok = false;
        std::string detail;
        std::string hint;
        const auto elapsed = [&] {
            return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - started).count();
        };
        const auto fail = [&](const Error& e) {
            ok = false;
            detail = e.message.substr(0, 400);
            hint = hint_for(e);
        };

        if (step == "key") {
            // The cheapest possible authenticated call: list one model. Proves DNS, TLS and the key in about a second.
            if (deps.gemini_key.empty()) {
                detail = "GEMINI_API_KEY is not set in backend/.env";
                hint = "Add GEMINI_API_KEY=... to backend/.env and restart the server.";
            } else {
                providers::HttpRequest http;
                http.method = "GET";
                http.url = (deps.gemini_base_url.empty() ? std::string("https://generativelanguage.googleapis.com/v1beta") : deps.gemini_base_url) + "/models?pageSize=5";
                http.headers = {{"x-goog-api-key", deps.gemini_key}};
                http.timeout = std::chrono::seconds(20);
                util::CallTimer timer("key check", "models list");
                auto r = deps.http->send(http, request.server_stop);
                if (!r) {
                    timer.outcome("failed");
                    fail(r.error());
                } else if (r->status >= 200 && r->status < 300) {
                    timer.outcome("ok");
                    ok = true;
                    detail = "Google accepted the key (HTTP " + std::to_string(r->status) + ").";
                } else {
                    timer.outcome("HTTP " + std::to_string(r->status));
                    fail(Error{r->status == 429 ? ErrorCode::RateLimited : ErrorCode::ProviderUnavailable,
                               "HTTP " + std::to_string(r->status) + ": " + r->body.substr(0, 200)});
                    if (r->status == 400 || r->status == 401 || r->status == 403) hint = hint_for(Error{ErrorCode::ProviderUnavailable, "401 API key"});
                }
            }
        } else if (step == "quick" || step == "long" || step == "json") {
            providers::LlmRequest ping;
            if (step == "long") {
                ping.system_instruction = "You are a teacher. Write plain prose, no lists.";
                ping.user_content = "Explain how a rainbow forms in about 350 words.";
                ping.max_output_tokens = 4096;
            } else if (step == "json") {
                ping.system_instruction = "Return only JSON.";
                ping.user_content = "Give a title and three short facts about the Moon.";
                ping.max_output_tokens = 1024;
                ping.response_schema = nlohmann::json{{"type", "object"},
                                                      {"properties", {{"title", {{"type", "string"}}}, {"facts", {{"type", "array"}, {"items", {{"type", "string"}}}}}}},
                                                      {"required", nlohmann::json::array({"title", "facts"})}};
            } else {
                ping.system_instruction = "You are a connectivity check. Answer in at most five words.";
                ping.user_content = "Say hello.";
                ping.max_output_tokens = 64;
            }
            auto r = deps.llm->complete(ping, request.server_stop);
            if (r) {
                ok = true;
                detail = "Answered with model " + r->model + " (" + std::to_string(r->output_tokens) + " output tokens).";
            } else {
                fail(r.error());
            }
        } else if (step == "lesson") {
            // The exact request a real lesson makes (same prompt, same schema), on a tiny topic.
            services::LessonOptions options;
            options.language = "en";
            options.level = "school";
            const services::ExplanationEngine engine(deps.llm);
            auto r = engine.generate("Ohm's law: voltage equals current times resistance.", options, request.server_stop);
            if (r) {
                ok = true;
                detail = "A real lesson was written: " + std::to_string(r->lesson.segments.size()) + " parts, " +
                         std::to_string(r->attempts) + " model call(s), model " + r->model + ".";
            } else {
                fail(r.error());
            }
        } else if (step == "podcast") {
            services::PodcastOptions options;
            options.language = "en";
            options.host_count = 3;
            options.target_minutes = 3;
            const services::PodcastEngine engine(deps.llm);
            auto r = engine.generate("Ohm's law: voltage equals current times resistance. Resistors limit current.", options, request.server_stop);
            if (r) {
                ok = true;
                detail = "A real 3-host script was written: " + std::to_string(r->script.turns.size()) + " lines, " +
                         std::to_string(r->attempts) + " model call(s), model " + r->model + ".";
            } else {
                fail(r.error());
            }
        } else if (step == "voice" || step == "cloudvoice") {
            if (!deps.tts) {
                detail = "No voice engine is running on this server.";
                hint = "Add a Gemini key (cloud voices) or run scripts/setup-speech.ps1 (local voices), then restart.";
            } else {
                providers::TtsRequest speech;
                speech.text = "Hello. This is a voice test.";
                speech.language = "en";
                if (step == "cloudvoice") {  // Google's cloud voice, whatever local voices exist
                    speech.engine = "gemini-tts";
                    speech.voice_id = "en-kore";
                    speech.speaker_id = 3;
                } else if (const auto* v = VoiceLibrary::resolve("", "en")) {
                    speech.speaker_id = v->speaker_id;
                    speech.engine = std::string(v->engine);
                    speech.voice_id = std::string(v->id);
                }
                auto r = deps.tts->synthesize(speech, request.server_stop);
                if (r) {
                    ok = true;
                    detail = "A voice clip of " + std::to_string(static_cast<int>(r->duration_seconds() * 10) / 10) + "." + std::to_string(static_cast<int>(r->duration_seconds() * 10) % 10) + " seconds was made.";
                } else {
                    fail(r.error());
                }
            }
        } else {
            return json_response(400, {{"error", {{"code", "invalid_argument"}, {"message", "unknown step"}}}});
        }
        auto response = json_response(200, {{"step", step}, {"ok", ok}, {"ms", elapsed()}, {"detail", detail}, {"hint", hint}});
        response.headers.emplace_back("Cache-Control", "no-store");
        return response;
    }});
}

}  // namespace podclass::api
