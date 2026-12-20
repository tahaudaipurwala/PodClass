// status_routes.hpp - what this server can do right now, for the Settings page. Never contains a key.
#pragma once

#include <memory>
#include <string>
#include <vector>

#include "api/router.hpp"
#include "providers/http_client.hpp"
#include "providers/llm_provider.hpp"
#include "providers/tts_engine.hpp"

namespace podclass::api {

struct StatusInfo {
    std::vector<std::string> llm_providers;  // names in fallback order, e.g. {"gemini","groq"}
    std::string gemini_model;
    bool gemini_key_set = false;
    std::string gemini_key_kind;  // "AQ", "AIza" or "other": the shape only, never the key
    int gemini_key_length = 0;
    bool groq_key_set = false;
    int llm_timeout_seconds = 120;
    bool speech_on = false;
    std::vector<std::string> spoken_languages;  // language codes a voice can read aloud right now
    bool cloud_voice = false;                   // Gemini cloud voices are switched on (text goes to Google)
    std::vector<std::string> heard_languages;   // language codes speech-to-text can hear
    bool hindi_speech = false;
    bool listening_on = false;
    bool hindi_listening = false;
    bool photo_reading = false;
};

// GET  /api/v1/status          -> the facts above (no secrets)
// POST /api/v1/status/test-llm -> sends one tiny prompt: {"ok":bool,"ms":N,"model":"..","error":".."}
void register_status_routes(Router& router, StatusInfo info,
                            std::shared_ptr<providers::ILLMProvider> llm);

// What the one-click "Check everything" needs. Nothing here is ever sent to the browser.
struct DiagnoseDeps {
    std::shared_ptr<providers::ILLMProvider> llm;
    std::shared_ptr<providers::IHttpClient> http;
    std::shared_ptr<providers::ITTSEngine> tts;  // may be null
    std::string gemini_key;
    std::string gemini_base_url;  // empty = Google
};

// POST /api/v1/status/diagnose?step=key|quick|long|json|lesson|podcast|voice
//   -> {"step","ok","ms","detail","hint"}. Each step is one real call, timed, with a plain-words verdict.
void register_diagnose_routes(Router& router, DiagnoseDeps deps);

}  // namespace podclass::api
