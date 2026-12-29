// auth_routes.hpp - sign-in API and the gate that can require it.
//   GET  /api/v1/auth/me        {"auth_required":bool,"user":{"id","username"}|null}   (always allowed)
//   POST /api/v1/auth/register  {"username","email"?,"password","invite_code"?}  -> signs in (sets the cookie)
//   POST /api/v1/auth/login     {"username" (or the email),"password"}           -> sets the cookie
//   POST /api/v1/auth/forgot    {"email"}                  -> always {"ok":true}; mails a one-time link if the account exists
//   POST /api/v1/auth/reset     {"token","new_password"}   -> sets the new password, signs that person out everywhere
//   POST /api/v1/auth/logout    -> clears the cookie
// The session lives in an HttpOnly, SameSite=Lax cookie so audio and event streams, which cannot send headers,
// are covered too. Every POST must be JSON (415 otherwise), which a cross-site form cannot send.
#pragma once

#include <functional>
#include <memory>
#include <optional>

#include "api/router.hpp"
#include "services/auth_service.hpp"

namespace podclass::api {

struct AuthRouteOptions {
    bool required = false;       // PODCLASS_AUTH=required
    bool cookie_secure = false;  // add the Secure flag (HTTPS deployments)
};

void register_auth_routes(Router& router, std::shared_ptr<services::AuthService> auth, AuthRouteOptions options);

// A gateway guard: lets /health and /auth/* through and answers 401 to everything else without a valid session.
using Guard = std::function<std::optional<ApiResponse>(const ApiRequest&)>;
[[nodiscard]] Guard make_auth_guard(std::shared_ptr<services::AuthService> auth);

// Who is signed in (their user id), read from the session cookie.
[[nodiscard]] std::function<std::optional<std::string>(const ApiRequest&)> make_identify(std::shared_ptr<services::AuthService> auth);

}  // namespace podclass::api
