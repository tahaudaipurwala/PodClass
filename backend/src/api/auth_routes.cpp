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

json user_json(const std::string& id, const std::string& username) { return {{"id", id}, {"username", username}}; }

bool open_path(const std::string& path) {
    return path == "/api/v1/health" || path.starts_with("/api/v1/auth/") || path.starts_with("/api/v1/shared/");
}

}  // namespace

void register_auth_routes(Router& router, std::shared_ptr<services::AuthService> auth, AuthRouteOptions options) {
    router.add(Route{Method::Get, "/api/v1/auth/me", [auth, options](const ApiRequest& request) {
                         json user = nullptr;
                         const auto token = cookie_value(request.header("cookie"), kCookie);
                         if (const auto found = auth->authenticate(token); found && found->has_value()) {
                             user = user_json((*found)->id, (*found)->username);
                         }
                         auto r = json_response(200, {{"auth_required", options.required}, {"user", user}});
                         r.headers.emplace_back("Cache-Control", "no-store");
                         return r;
                     }});
    auto credentials = [](const ApiRequest& request, std::string& username, std::string& password, std::string& invite) {
        const json body = json::parse(request.body, nullptr, false);
        if (!body.is_object() || !body.contains("username") || !body["username"].is_string() || !body.contains("password") ||
            !body["password"].is_string()) {
            return false;
        }
        username = body["username"].get<std::string>();
        password = body["password"].get<std::string>();
        invite = body.contains("invite_code") && body["invite_code"].is_string() ? body["invite_code"].get<std::string>() : "";
        return true;
    };
    auto signed_in = [options](const services::SignedIn& s) {
        auto r = json_response(200, {{"user", user_json(s.user_id, s.username)}});
        r.headers.emplace_back("Set-Cookie", set_cookie(s.token, s.max_age_seconds, options.cookie_secure));
        r.headers.emplace_back("Cache-Control", "no-store");
        return r;
    };
    router.add(Route{Method::Post, "/api/v1/auth/register", [auth, credentials, signed_in](const ApiRequest& request) {
                         std::string u, p, i;
                         if (!credentials(request, u, p, i)) {
                             return error_response(400, "invalid_argument", "send {\"username\", \"password\"}", false, request.request_id);
                         }
                         auto s = auth->register_user(u, p, i);
                         if (!s) return error_response(s.error(), request.request_id);
                         return signed_in(*s);
                     }});
    router.add(Route{Method::Post, "/api/v1/auth/login", [auth, credentials, signed_in](const ApiRequest& request) {
                         std::string u, p, i;
                         if (!credentials(request, u, p, i)) {
                             return error_response(400, "invalid_argument", "send {\"username\", \"password\"}", false, request.request_id);
                         }
                         auto s = auth->login(u, p);
                         if (!s) return error_response(s.error(), request.request_id);
                         return signed_in(*s);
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
