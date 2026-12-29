// settings.hpp - backend settings from environment variables and an optional
// .env file. Secrets live ONLY here, on the backend (SECURITY_AND_PRIVACY.md §6).
//
// Precedence: a real environment variable wins over the same key in .env, so
// CI and hosting platforms can override a developer's local file.
#pragma once

#include <filesystem>
#include <functional>
#include <map>
#include <optional>
#include <string>
#include <vector>
#include <string_view>

#include "domain/result.hpp"

namespace podclass::config {

using EnvLookup = std::function<std::optional<std::string>(std::string_view name)>;

// Parses .env text: KEY=VALUE lines, '#' comments, blank lines, optional
// "export " prefix, optional single or double quotes around the value.
// Malformed lines are reported with their line number (never their value,
// which may be a secret).
[[nodiscard]] Result<std::map<std::string, std::string>> parse_dotenv(std::string_view text);

// Reads and parses a .env file. A missing file is not an error (empty map).
[[nodiscard]] Result<std::map<std::string, std::string>> load_dotenv_file(
    const std::filesystem::path& path);

// Lookup backed by the real process environment (portable, no MSVC getenv warning).
[[nodiscard]] EnvLookup process_environment();

// Lookup that checks `primary` first, then the .env values.
[[nodiscard]] EnvLookup layered(EnvLookup primary, std::map<std::string, std::string> dotenv);

struct Settings {
    std::string gemini_api_key;  // GEMINI_API_KEY (required for Gemini)
    std::string gemini_model;
    bool gemini_low_thinking = true;  // PODCLASS_GEMINI_THINKING=off sends no thinking setting
    std::string gemini_base_url;  // PODCLASS_GEMINI_BASE_URL: for a proxy or a test double; default is Google
    std::vector<std::string> gemini_fallback_models;  // PODCLASS_GEMINI_FALLBACK_MODELS (comma list)
    std::string gemini_tts_model;   // PODCLASS_GEMINI_TTS_MODEL: cloud voice model
    bool cloud_voice = true;        // PODCLASS_CLOUD_VOICE=off turns Google cloud voices off (text then stays on this computer)
    int llm_long_calls = 4;   // PODCLASS_LLM_LONG_CALLS (0..8, 0 = no limit): lessons/podcast scripts at once
    int llm_quick_calls = 8;  // PODCLASS_LLM_QUICK_CALLS (0..8): Agent/tutor/test answers at once
    int llm_timeout_seconds = 75;  // PODCLASS_LLM_TIMEOUT_SECONDS (10..600)
    std::string groq_api_key;   // GROQ_API_KEY (optional fallback)
    std::string groq_model;     // PODCLASS_GROQ_MODEL
    std::string openai_api_key;     // OPENAI_API_KEY (optional)
    std::string openai_model;       // PODCLASS_OPENAI_MODEL (default gpt-4o-mini)
    std::string anthropic_api_key;  // ANTHROPIC_API_KEY (optional)
    std::string anthropic_model;    // PODCLASS_ANTHROPIC_MODEL (default claude-haiku-5-5)
    std::vector<std::string> llm_order;  // PODCLASS_LLM_ORDER, e.g. "gemini,claude,openai,groq,local" (default: that order)
    int llm_hedge_seconds = 10;     // PODCLASS_HEDGE_SECONDS: start the next provider if one is silent this long (short answers)
    std::string local_llm_url;  // PODCLASS_LOCAL_LLM_URL, e.g. http://127.0.0.1:8080/v1 (optional)
    std::string local_llm_model;    // PODCLASS_LOCAL_LLM_MODEL (optional)                //
                                    // PODCLASS_GEMINI_MODEL (default below)
    std::string stt_model_dir;      // PODCLASS_STT_MODEL_DIR: unpacked sherpa-onnx Whisper folder (optional)
    std::string tts_model_dir;      // PODCLASS_TTS_MODEL_DIR: unpacked kokoro folder (optional)
    std::string data_dir = "data";  // PODCLASS_DATA_DIR: database + audio files (server)
    std::string voice_packs_dir;    // PODCLASS_VOICE_PACKS_DIR: folder of per-language voice packs (optional)
    std::string tts_lexicon;        // PODCLASS_TTS_LEXICON: lexicon file (optional)
    std::string espeak_path;        // PODCLASS_ESPEAK_PATH: espeak-ng program for Hindi (default: "espeak-ng" on PATH)
    std::optional<std::string> https_proxy;  // HTTPS_PROXY / https_proxy (optional)
    std::string ca_cert_file;                // PODCLASS_CA_CERT_FILE (optional extra CA bundle)
    // PODCLASS_CORS_ORIGINS: comma-separated web origins that may call the API from another site
    // (e.g. the Android app's https://localhost). Empty = none, the safe default. Exact match, no '*'.
    std::vector<std::string> cors_origins;
    // PODCLASS_AUTH=required: every request except /health and /auth/* needs a signed-in session. Default off.
    bool auth_required = false;
    std::string clone_url;          // PODCLASS_CLONE_URL: the own-voice add-on (tools/clone_service), e.g. http://127.0.0.1:8200
    std::string admin_user;         // PODCLASS_ADMIN_USER: with sign-in on, the only account that may change the AI connection
    std::string secret_key;         // PODCLASS_SECRET_KEY: passphrase that encrypts saved keys (default: a random file in the data folder)
    std::string invite_code;        // PODCLASS_INVITE_CODE: needed to register. Empty = only the very first account may register.
    bool open_signup = false;       // PODCLASS_OPEN_SIGNUP=1: anyone may create an account (an invite code, if set, is still needed)
    int max_users = 0;              // PODCLASS_MAX_USERS: stop new sign-ups at this many accounts (0 = no limit)
    std::string public_url;         // PODCLASS_PUBLIC_URL: the web address people use, for links in emails (e.g. https://podclass-app.netlify.app)
    std::string brevo_api_key;      // BREVO_API_KEY: sends the "forgot password" email (free plan). Empty = the link is printed in the server window
    std::string mail_from;          // PODCLASS_MAIL_FROM: the verified sender address in Brevo
    std::string mail_from_name = "PodClass";  // PODCLASS_MAIL_FROM_NAME
    bool cookie_secure = false;     // PODCLASS_COOKIE_SECURE=1: mark the session cookie Secure (set when served over HTTPS)
    std::vector<std::string> cors_invalid;   // entries that were not a plain origin (the server refuses to start)

    // For logs and the CLI: never prints the key, only whether it is set.
    [[nodiscard]] std::string describe() const;
};

inline constexpr std::string_view kDefaultGeminiModel = "gemini-3.8-flash";
inline constexpr std::string_view kDefaultGroqModel = "openai/gpt-oss-120b";

[[nodiscard]] Settings load_settings(const EnvLookup& env);

// "scheme://host[:port]" with scheme http, https or capacitor (the iOS app); no path, query, credentials or wildcard.
[[nodiscard]] bool is_valid_origin(std::string_view origin) noexcept;

}  // namespace podclass::config
