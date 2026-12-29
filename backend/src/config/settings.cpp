#include "config/settings.hpp"

#include <cctype>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <utility>

#include "util/text.hpp"

namespace podclass::config {
namespace {

bool valid_key(std::string_view key) {
    if (key.empty()) {
        return false;
    }
    for (const char c : key) {
        const bool ok =
            (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_';
        if (!ok) {
            return false;
        }
    }
    return !(key.front() >= '0' && key.front() <= '9');
}

std::optional<std::string> non_empty(const EnvLookup& env, std::string_view name) {
    auto value = env(name);
    if (value && !value->empty()) {
        return value;
    }
    return std::nullopt;
}

}  // namespace

Result<std::map<std::string, std::string>> parse_dotenv(std::string_view text) {
    std::map<std::string, std::string> out;
    std::size_t line_no = 0;
    std::size_t pos = 0;
    while (pos <= text.size()) {
        const auto eol = text.find('\n', pos);
        std::string_view line =
            text.substr(pos, eol == std::string_view::npos ? std::string_view::npos : eol - pos);
        pos = eol == std::string_view::npos ? text.size() + 1 : eol + 1;
        ++line_no;

        line = text::trim(line);
        if (line.empty() || line.front() == '#') {
            continue;
        }
        if (line.starts_with("export ")) {
            line = text::trim(line.substr(7));
        }
        const auto eq = line.find('=');
        if (eq == std::string_view::npos) {
            return Error{ErrorCode::InvalidArgument,
                         ".env line " + std::to_string(line_no) + ": expected KEY=VALUE"};
        }
        const auto key = text::trim(line.substr(0, eq));
        auto value = text::trim(line.substr(eq + 1));
        if (!valid_key(key)) {
            return Error{ErrorCode::InvalidArgument,
                         ".env line " + std::to_string(line_no) + ": invalid key name"};
        }
        if (value.size() >= 2 && (value.front() == '"' || value.front() == '\'') &&
            value.back() == value.front()) {
            value = value.substr(1, value.size() - 2);
        } else if (const auto hash = value.find(" #"); hash != std::string_view::npos) {
            value = text::trim(value.substr(0, hash));  // inline comment after unquoted value
        }
        out[std::string(key)] = std::string(value);
    }
    return out;
}

Result<std::map<std::string, std::string>> load_dotenv_file(const std::filesystem::path& path) {
    std::error_code ec;
    if (!std::filesystem::exists(path, ec)) {
        return std::map<std::string, std::string>{};
    }
    std::ifstream file(path, std::ios::binary);
    if (!file) {
        return Error{ErrorCode::InvalidArgument, "cannot read " + path.string()};
    }
    std::stringstream buffer;
    buffer << file.rdbuf();
    std::string content = buffer.str();
    if (content.starts_with("\xEF\xBB\xBF")) {
        content.erase(0, 3);  // UTF-8 BOM written by some Windows editors
    }
    return parse_dotenv(content);
}

EnvLookup process_environment() {
    return [](std::string_view name) -> std::optional<std::string> {
        const std::string key(name);
#ifdef _MSC_VER
        // getenv() is flagged as unsafe by MSVC (C4996, an error under /WX).
        char* buffer = nullptr;
        std::size_t size = 0;
        if (_dupenv_s(&buffer, &size, key.c_str()) != 0 || buffer == nullptr) {
            return std::nullopt;
        }
        std::string value(buffer);
        std::free(buffer);
        return value;
#else
        const char* value = std::getenv(key.c_str());  // NOLINT(concurrency-mt-unsafe)
        if (value == nullptr) {
            return std::nullopt;
        }
        return std::string(value);
#endif
    };
}

EnvLookup layered(EnvLookup primary, std::map<std::string, std::string> dotenv) {
    return [primary = std::move(primary),
            dotenv = std::move(dotenv)](std::string_view name) -> std::optional<std::string> {
        if (auto value = primary(name)) {
            return value;
        }
        if (const auto it = dotenv.find(std::string(name)); it != dotenv.end()) {
            return it->second;
        }
        return std::nullopt;
    };
}

bool is_valid_origin(std::string_view origin) noexcept {
    std::string_view rest;
    if (origin.starts_with("https://")) {
        rest = origin.substr(8);
    } else if (origin.starts_with("http://")) {
        rest = origin.substr(7);
    } else if (origin.starts_with("capacitor://")) {
        rest = origin.substr(12);  // the iOS app's own address (iOS reserves http/https for the web view itself)
    } else {
        return false;
    }
    const auto colon = rest.find(':');
    const auto host = rest.substr(0, colon);
    if (host.empty() || host.front() == '.' || host.back() == '.' || host.front() == '-') {
        return false;
    }
    for (const char c : host) {
        const bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '-';
        if (!ok) {
            return false;  // upper case, '*', '@', '/', '?' and everything else
        }
    }
    if (colon == std::string_view::npos) {
        return true;
    }
    const auto port = rest.substr(colon + 1);
    if (port.empty() || port.size() > 5) {
        return false;
    }
    for (const char c : port) {
        if (c < '0' || c > '9') {
            return false;
        }
    }
    return true;
}

Settings load_settings(const EnvLookup& env) {
    Settings s;
    s.gemini_api_key = non_empty(env, "GEMINI_API_KEY").value_or("");
    s.gemini_low_thinking = non_empty(env, "PODCLASS_GEMINI_THINKING").value_or("low") != "off";
    s.gemini_base_url = non_empty(env, "PODCLASS_GEMINI_BASE_URL").value_or("https://generativelanguage.googleapis.com/v1beta");
    {   // a pasted key often carries a BOM, quotes, spaces or a line break: none of them belong to the key
        std::string k;
        for (const char c : s.gemini_api_key) {
            if (static_cast<unsigned char>(c) > 32 && static_cast<unsigned char>(c) < 127 && c != '"' && c != '\'') k.push_back(c);
        }
        s.gemini_api_key = std::move(k);
    }
    s.gemini_tts_model = non_empty(env, "PODCLASS_GEMINI_TTS_MODEL").value_or("gemini-3.8-flash-tts");
    s.cloud_voice = non_empty(env, "PODCLASS_CLOUD_VOICE").value_or("on") != "off";
    s.gemini_model =
        non_empty(env, "PODCLASS_GEMINI_MODEL").value_or(std::string(kDefaultGeminiModel));
    {
        const std::string list = non_empty(env, "PODCLASS_GEMINI_FALLBACK_MODELS").value_or("gemini-3.8-flash-lite,gemini-3.5-flash");
        std::string cur;
        for (const char c : list + ",") {
            if (c == ',') {
                if (!cur.empty() && cur != "none") s.gemini_fallback_models.push_back(cur);
                cur.clear();
            } else if (c != ' ') {
                cur.push_back(c);
            }
        }
    }
    for (const auto& [name, field] : {std::pair<const char*, int*>{"PODCLASS_LLM_LONG_CALLS", &s.llm_long_calls},
                                      std::pair<const char*, int*>{"PODCLASS_LLM_QUICK_CALLS", &s.llm_quick_calls}}) {
        if (const auto v = non_empty(env, name)) {
            const int n = std::atoi(v->c_str());
            if (n >= 0 && n <= 8) *field = n;
        }
    }
    if (const auto t = non_empty(env, "PODCLASS_LLM_TIMEOUT_SECONDS")) {
        const int n = std::atoi(t->c_str());
        if (n >= 10 && n <= 600) {
            s.llm_timeout_seconds = n;
        }
    }
    if (const auto a = non_empty(env, "PODCLASS_AUTH")) s.auth_required = (*a == "required");
    if (const auto c = non_empty(env, "PODCLASS_INVITE_CODE")) s.invite_code = *c;
    if (const auto c = non_empty(env, "PODCLASS_OPEN_SIGNUP")) s.open_signup = (*c == "1" || *c == "true" || *c == "on");
    if (const auto c = non_empty(env, "PODCLASS_MAX_USERS")) {
        const int n = std::atoi(c->c_str());
        if (n > 0 && n <= 1'000'000) s.max_users = n;
    }
    if (auto c = non_empty(env, "PODCLASS_PUBLIC_URL")) {
        while (!c->empty() && c->back() == '/') c->pop_back();
        s.public_url = *c;
    }
    s.brevo_api_key = non_empty(env, "BREVO_API_KEY").value_or("");
    s.mail_from = non_empty(env, "PODCLASS_MAIL_FROM").value_or("");
    s.mail_from_name = non_empty(env, "PODCLASS_MAIL_FROM_NAME").value_or("PodClass");
    if (const auto c = non_empty(env, "PODCLASS_ADMIN_USER")) s.admin_user = *c;
    if (const auto c = non_empty(env, "PODCLASS_CLONE_URL")) s.clone_url = *c;
    if (const auto c = non_empty(env, "PODCLASS_SECRET_KEY")) s.secret_key = *c;
    if (const auto c = non_empty(env, "PODCLASS_COOKIE_SECURE")) s.cookie_secure = (*c == "1" || *c == "true");
    s.groq_api_key = non_empty(env, "GROQ_API_KEY").value_or("");
    s.groq_model = non_empty(env, "PODCLASS_GROQ_MODEL").value_or(std::string(kDefaultGroqModel));
    s.openai_api_key = non_empty(env, "OPENAI_API_KEY").value_or("");
    s.openai_model = non_empty(env, "PODCLASS_OPENAI_MODEL").value_or("gpt-4o-mini");
    s.anthropic_api_key = non_empty(env, "ANTHROPIC_API_KEY").value_or("");
    s.anthropic_model = non_empty(env, "PODCLASS_ANTHROPIC_MODEL").value_or("claude-haiku-5-5");
    if (const auto order = non_empty(env, "PODCLASS_LLM_ORDER")) {
        std::string cur;
        for (const char c : *order + ",") {
            if (c == ',') {
                if (!cur.empty()) s.llm_order.push_back(cur);
                cur.clear();
            } else if (c != ' ') {
                cur.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(c))));
            }
        }
    }
    if (const auto h = non_empty(env, "PODCLASS_HEDGE_SECONDS")) {
        const int n = std::atoi(h->c_str());
        if (n >= 3 && n <= 120) s.llm_hedge_seconds = n;
    }
    // Ollama is the permanent last resort: it is in the chain unless the person writes PODCLASS_LOCAL_LLM_URL=off.
    // An empty model means "use whatever model Ollama has installed" (looked up when needed).
    s.local_llm_url = non_empty(env, "PODCLASS_LOCAL_LLM_URL").value_or("http://127.0.0.1:11434/v1");
    if (s.local_llm_url == "off") s.local_llm_url.clear();
    s.local_llm_model = non_empty(env, "PODCLASS_LOCAL_LLM_MODEL").value_or("");
    s.stt_model_dir = non_empty(env, "PODCLASS_STT_MODEL_DIR").value_or("");
    s.tts_model_dir = non_empty(env, "PODCLASS_TTS_MODEL_DIR").value_or("");
    s.data_dir = non_empty(env, "PODCLASS_DATA_DIR").value_or("data");
    s.voice_packs_dir = non_empty(env, "PODCLASS_VOICE_PACKS_DIR").value_or("");
    s.tts_lexicon = non_empty(env, "PODCLASS_TTS_LEXICON").value_or("");
    s.espeak_path = non_empty(env, "PODCLASS_ESPEAK_PATH").value_or("");
    s.https_proxy = non_empty(env, "HTTPS_PROXY");
    if (!s.https_proxy) {
        s.https_proxy = non_empty(env, "https_proxy");
    }
    s.ca_cert_file = non_empty(env, "PODCLASS_CA_CERT_FILE").value_or("");
    if (const auto list = non_empty(env, "PODCLASS_CORS_ORIGINS")) {
        std::string_view rest = *list;
        while (!rest.empty()) {
            const auto comma = rest.find(',');
            auto entry = rest.substr(0, comma);
            rest = comma == std::string_view::npos ? std::string_view{} : rest.substr(comma + 1);
            while (!entry.empty() && entry.front() == ' ') entry.remove_prefix(1);
            while (!entry.empty() && entry.back() == ' ') entry.remove_suffix(1);
            if (entry.empty()) {
                continue;
            }
            (is_valid_origin(entry) ? s.cors_origins : s.cors_invalid).emplace_back(entry);
        }
    }
    return s;
}

std::string Settings::describe() const {
    return "GEMINI_API_KEY=" + std::string(gemini_api_key.empty() ? "(not set)" : "(set)") +
           ", GROQ_API_KEY=" + std::string(groq_api_key.empty() ? "(not set)" : "(set)") +
           ", OPENAI_API_KEY=" + std::string(openai_api_key.empty() ? "(not set)" : "(set)") +
           ", ANTHROPIC_API_KEY=" + std::string(anthropic_api_key.empty() ? "(not set)" : "(set)") +
           ", local LLM=" + (local_llm_url.empty() ? "(none)" : local_llm_url) +
           ", TTS model=" + (tts_model_dir.empty() ? "(none)" : tts_model_dir) +
           ", model=" + gemini_model + ", proxy=" + (https_proxy ? "(set)" : "(none)") +
           ", extra CA file=" + (ca_cert_file.empty() ? "(none)" : ca_cert_file);
}

}  // namespace podclass::config
