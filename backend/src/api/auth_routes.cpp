#include "api/auth_routes.hpp"

#include "domain/error.hpp"

namespace podclass::api {
namespace {

using nlohmann::json;
constexpr const char* kCookie = "podclass_session";

std::string cookie_value(const std::string& header, const std::string& name) {
    std::size_t pos = 0;
    while (pos < header.size()) {
        auto end = header.find(';', pos);
        if (end == std::string::npos) end = header.size();
        auto part = header.substr(pos, end - pos);
        while (!part.empty() && part.front() == ' ') part.erase(part.begin());
        if (part.size() > name.size() && part.compare(0, name.size(), name) == 0 && part[name.size()] == '=') {
            return part.substr(name.size() + 1);
        }
        pos = end + 1;
    }
    return {};
}

std::string set_cookie(const std::string& value, int max_age, bool secure) {
    return std::string(kCookie) + "=" + value + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + std::to_string(max_age) +
           (secure ? "; Secure" : "");
}

json user_json(const std::string& id, const std::string& username, std::int64_t created_at = 0, const std::string& email = "") {
    json j = {{"id", id}, {"username", username}};
    if (!email.empty()) j["email"] = email;
    if (created_at > 0) j["created_at"] = created_at;
    return j;
}

bool open_path(const std::string& path) {
    return path == "/api/v1/health" || path.starts_with("/api/v1/auth/") || path.starts_with("/api/v1/shared/");
}

}  // namespace

void register_auth_routes(Router& router, std::shared_ptr<services::AuthService> auth, AuthRouteOptions options) {
    router.add(Route{Method::Get, "/api/v1/auth/me", [auth, options](const ApiRequest& request) {
                         json user = nullptr;
                         const auto token = cookie_value(request.header("cookie"), kCookie);
                         if (const auto found = auth->authenticate(token); found && found->has_value()) {
                             user = user_json((*found)->id, (*found)->username, (*found)->created_at, (*found)->email);
                         }
                         json out = {{"auth_required", options.required}, {"user", user}};
                         if (!user.is_null()) {
                             if (const auto n = auth->active_sessions(user["id"].get<std::string>()); n) out["sessions"] = *n;
                         }
                         auto r = json_response(200, out);
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});
    // "username" is the name to sign in with: for sign-in it may also be the email address.
    auto credentials = [](const ApiRequest& request, std::string& username, std::string& password, std::string& invite,
                          std::string& email) {
        const json body = json::parse(request.body, nullptr, false);
        if (!body.is_object() || !body.contains("username") || !body["username"].is_string() || !body.contains("password") ||
            !body["password"].is_string()) {
            return false;
        }
        username = body["username"].get<std::string>();
        password = body["password"].get<std::string>();
        invite = body.contains("invite_code") && body["invite_code"].is_string() ? body["invite_code"].get<std::string>() : "";
        email = body.contains("email") && body["email"].is_string() ? body["email"].get<std::string>() : "";
        return true;
    };
    auto signed_in = [options](const services::SignedIn& s) {
        auto r = json_response(200, {{"user", user_json(s.user_id, s.username)}});
        r.headers.emplace_back("Set-Cookie", set_cookie(s.token, s.max_age_seconds, options.cookie_secure));
        r.headers.emplace_back("Cache-Control", "no-store");
        return r;
    };
    router.add(Route{Method::Post, "/api/v1/auth/register", [auth, credentials, signed_in](const ApiRequest& request) {
                         std::string u, p, i, e;
                         if (!credentials(request, u, p, i, e)) {
                             return error_response(400, "invalid_argument", "send {\"username\", \"email\", \"password\"}", false, request.request_id);
                         }
                         auto s = auth->register_user(u, p, i, e);
                         if (!s) return error_response(s.error(), request.request_id);
                         return signed_in(*s);
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/login", [auth, credentials, signed_in](const ApiRequest& request) {
                         std::string u, p, i, e;
                         if (!credentials(request, u, p, i, e)) {
                             return error_response(400, "invalid_argument", "send {\"username\", \"password\"}", false, request.request_id);
                         }
                         auto s = auth->login(u, p);
                         if (!s) return error_response(s.error(), request.request_id);
                         return signed_in(*s);
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/forgot", [auth](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("email") || !body["email"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"email\"}", false, request.request_id);
                         }
                         const auto done = auth->request_password_reset(body["email"].get<std::string>());
                         if (!done) return error_response(done.error(), request.request_id);
                         auto r = json_response(200, {{"ok", true}});  // the same whether or not the address has an account
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/reset", [auth](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("token") || !body["token"].is_string() || !body.contains("new_password") ||
                             !body["new_password"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"token\", \"new_password\"}", false, request.request_id);
                         }
                         const auto done = auth->reset_password(body["token"].get<std::string>(), body["new_password"].get<std::string>());
                         if (!done) return error_response(done.error(), request.request_id);
                         auto r = json_response(200, {{"ok", true}});
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/password", [auth](const ApiRequest& request) {
                         const json body = json::parse(request.body, nullptr, false);
                         if (!body.is_object() || !body.contains("current_password") || !body["current_password"].is_string() ||
                             !body.contains("new_password") || !body["new_password"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"current_password\", \"new_password\"}", false, request.request_id);
                         }
                         const auto token = cookie_value(request.header("cookie"), kCookie);
                         const auto done = auth->change_password(token, body["current_password"].get<std::string>(), body["new_password"].get<std::string>());
                         if (!done) return error_response(done.error(), request.request_id);
                         auto r = json_response(200, {{"ok", true}});
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/logout-all", [auth, options](const ApiRequest& request) {
                         (void)auth->logout_everywhere(cookie_value(request.header("cookie"), kCookie));
                         auto r = json_response(200, {{"ok", true}});
                         r.headers.emplace_back("Set-Cookie", set_cookie("", 0, options.cookie_secure));
                         return r;
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/logout", [auth, options](const ApiRequest& request) {
                         (void)auth->logout(cookie_value(request.header("cookie"), kCookie));
                         auto r = json_response(200, {{"ok", true}});
                         r.headers.emplace_back("Set-Cookie", set_cookie("", 0, options.cookie_secure));
                         return r;
                     }});
}

Guard make_auth_guard(std::shared_ptr<services::AuthService> auth) {
    return [auth](const ApiRequest& request) -> std::optional<ApiResponse> {
        if (open_path(request.path)) return std::nullopt;
        const auto token = cookie_value(request.header("cookie"), kCookie);
        const auto found = auth->authenticate(token);
        if (found && found->has_value()) return std::nullopt;
        return error_response(401, "unauthorized", "sign in first", false, request.request_id);
    };
}

std::function<std::optional<std::string>(const ApiRequest&)> make_identify(std::shared_ptr<services::AuthService> auth) {
    return [auth](const ApiRequest& request) -> std::optional<std::string> {
        const auto token = cookie_value(request.header("cookie"), kCookie);
        const auto found = auth->authenticate(token);
        if (found && found->has_value()) return (*found)->id;
        return std::nullopt;
    };
}

}  // namespace podclass::api
