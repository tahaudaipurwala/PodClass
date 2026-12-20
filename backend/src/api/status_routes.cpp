#include "api/status_routes.hpp"

#include <chrono>
#include <utility>

#include "domain/error.hpp"
#include "util/call_log.hpp"

namespace podclass::api {

void register_status_routes(Router& router, StatusInfo info,
                            std::shared_ptr<providers::ILLMProvider> llm) {
    router.add(Route{Method::Get, "/api/v1/status", [info](const ApiRequest&) {
                         auto response = json_response(
                             200, {{"llm", {{"providers", info.llm_providers},
                                            {"gemini_model", info.gemini_model},
                                            {"gemini_key_set", info.gemini_key_set}, {"gemini_key_kind", info.gemini_key_kind}, {"gemini_key_length", info.gemini_key_length},
                                            {"groq_key_set", info.groq_key_set},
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

}  // namespace podclass::api
