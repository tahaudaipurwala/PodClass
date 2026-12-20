#include "app/connection_routes.hpp"

#include <cctype>
#include <chrono>

#include "domain/error.hpp"

namespace podclass::app {
namespace {

using nlohmann::json;

std::string trim(std::string s) {
    const auto issp = [](unsigned char c) { return std::isspace(c) != 0; };
    while (!s.empty() && issp(static_cast<unsigned char>(s.back()))) s.pop_back();
    std::size_t i = 0;
    while (i < s.size() && issp(static_cast<unsigned char>(s[i]))) ++i;
    return s.substr(i);
}

bool plain_text(const std::string& s, std::size_t max) {
    if (s.size() > max) return false;
    for (const char ch : s) {
        const auto c = static_cast<unsigned char>(ch);
        if (c < 0x20 || c == 0x7f || c == ' ') return false;
    }
    return true;
}

bool is_local(const std::string& url) {
    return url.find("://localhost") != std::string::npos || url.find("://127.0.0.1") != std::string::npos ||
           url.find("://[::1]") != std::string::npos || url.find("://host.docker.internal") != std::string::npos;
}

api::ApiResponse bad(const api::ApiRequest& r, const std::string& message) {
    return api::error_response(400, "invalid_argument", message, false, r.request_id);
}

}  // namespace

std::string apply_connection(const ConnectionDeps& deps) {
    const auto custom = deps.store->load();
    const auto chain = make_llm_chain(deps.settings, deps.http, custom);
    deps.llm->set(chain.provider, chain.description);
    return chain.description;
}

void register_connection_routes(api::Router& router, ConnectionDeps deps_in) {
    const auto deps = std::make_shared<ConnectionDeps>(std::move(deps_in));
    const auto can_edit = [deps](const api::ApiRequest& request) {
        if (!deps->settings.auth_required) return true;
        return !deps->settings.admin_user.empty() && !request.user_id.empty() &&
               deps->username_of(request.user_id) == deps->settings.admin_user;
    };
    const auto describe = [deps, can_edit](const api::ApiRequest& request) {
        const auto c = deps->store->load();
        json out{{"configured", c.has_value()},
                 {"kind", c ? c->kind : "openai"},
                 {"base_url", c ? c->base_url : ""},
                 {"model", c ? c->model : ""},
                 {"key_set", c && !c->api_key.empty()},
                 {"can_edit", can_edit(request)},
                 {"active", deps->llm->description()}};
        auto r = api::json_response(200, out);
        r.headers.emplace_back("Cache-Control", "no-store");
        return r;
    };
    const auto refuse = [](const api::ApiRequest& request) {
        return api::error_response(403, "forbidden",
                                   "only the server's admin account may change the AI connection (PODCLASS_ADMIN_USER)", false,
                                   request.request_id);
    };

    // Reads and checks a body; `existing` supplies the stored key when the body leaves it out.
    const auto parse = [deps](const api::ApiRequest& request, CustomConnection& out, std::string& problem) {
        const json body = json::parse(request.body.empty() ? "{}" : request.body, nullptr, false);
        if (!body.is_object()) { problem = "the body must be a JSON object"; return false; }
        const auto text = [&](const char* key) { return body.contains(key) && body[key].is_string() ? trim(body[key].get<std::string>()) : std::string{}; };
        const auto stored = deps->store->load();
        out.kind = text("kind").empty() ? (stored ? stored->kind : "openai") : text("kind");
        if (out.kind != "gemini" && out.kind != "openai") { problem = "kind must be gemini or openai"; return false; }
        out.base_url = body.contains("base_url") ? text("base_url") : (stored ? stored->base_url : "");
        out.model = body.contains("model") ? text("model") : (stored ? stored->model : "");
        out.api_key = text("api_key");
        if (out.api_key.empty() && stored && stored->kind == out.kind) out.api_key = stored->api_key;
        if (!plain_text(out.api_key, 500)) { problem = "the key must be one line of up to 500 characters with no spaces"; return false; }
        if (!plain_text(out.model, 120)) { problem = "the model name must be up to 120 characters with no spaces"; return false; }
        if (out.kind == "openai") {
            if (out.base_url.empty() || !plain_text(out.base_url, 300) ||
                (out.base_url.rfind("http://", 0) != 0 && out.base_url.rfind("https://", 0) != 0)) {
                problem = "the address must start with http:// or https:// (for example http://localhost:11434/v1)";
                return false;
            }
            if (out.model.empty()) { problem = "type the model name (for example llama3.2)"; return false; }
            if (out.api_key.empty() && !is_local(out.base_url)) { problem = "this service needs a key"; return false; }
        } else {
            if (out.api_key.empty()) { problem = "paste your Gemini key"; return false; }
            if (!out.base_url.empty() && (out.base_url.rfind("https://", 0) != 0 || !plain_text(out.base_url, 300))) {
                problem = "a custom Gemini address must start with https://";
                return false;
            }
        }
        return true;
    };

    router.add(api::Route{api::Method::Get, "/api/v1/connection", [describe](const api::ApiRequest& request) { return describe(request); }});

    router.add(api::Route{api::Method::Put, "/api/v1/connection", [deps, can_edit, refuse, parse, describe](const api::ApiRequest& request) {
                              if (!can_edit(request)) return refuse(request);
                              CustomConnection c;
                              std::string problem;
                              if (!parse(request, c, problem)) return bad(request, problem);
                              if (!deps->store->save(c)) {
                                  return api::error_response(500, "internal", "the connection could not be saved in the data folder", false, request.request_id);
                              }
                              apply_connection(*deps);
                              return describe(request);
                          }});

    router.add(api::Route{api::Method::Delete, "/api/v1/connection", [deps, can_edit, refuse, describe](const api::ApiRequest& request) {
                              if (!can_edit(request)) return refuse(request);
                              deps->store->clear();
                              apply_connection(*deps);
                              return describe(request);
                          }});

    router.add(api::Route{api::Method::Post, "/api/v1/connection/test", [deps, can_edit, refuse, parse](const api::ApiRequest& request) {
                              if (!can_edit(request)) return refuse(request);
                              CustomConnection c;
                              std::string problem;
                              if (!parse(request, c, problem)) return bad(request, problem);
                              const auto provider = make_custom_provider(c, deps->settings, deps->http);
                              providers::LlmRequest ping;
                              ping.system_instruction = "Reply with the single word: ok";
                              ping.user_content = "Say ok.";
                              ping.max_output_tokens = 64;
                              ping.temperature = 0;
                              const auto start = std::chrono::steady_clock::now();
                              const auto answer = provider->complete(ping, request.server_stop);
                              const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count();
                              json out{{"ok", answer.has_value()}, {"ms", ms}, {"model", answer ? json(answer->model) : json(nullptr)},
                                       {"error", answer ? json(nullptr) : json(answer.error().message)}};
                              auto r = api::json_response(200, out);
                              r.headers.emplace_back("Cache-Control", "no-store");
                              return r;
                          }});
}

}  // namespace podclass::app
