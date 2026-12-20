// api_gateway.hpp - the policy layer in front of every handler (the "API
// Gateway" of ARCHITECTURE.md): rate limit, routing (404/405), body media type
// (415), body size (413 as a second line of defence), exceptions -> 500, and
// the security headers. Pure C++: no sockets, fully unit-testable.
#pragma once

#include <cstddef>
#include <functional>
#include <optional>
#include <memory>
#include <string>
#include <vector>

#include "api/api_types.hpp"
#include "api/rate_limiter.hpp"
#include "api/router.hpp"
#include "storage/ownership_repository.hpp"

namespace podclass::api {

struct GatewayOptions {
    std::size_t max_body_bytes = 1U << 20;  // 1 MiB; 20,000 Hindi characters are ~60 KB
    double rate_burst = 30;                 // requests allowed at once, per client IP
    double rate_per_second = 5;             // steady refill
    // Web origins allowed to call the API from another site (exact match, e.g. "https://localhost"
    // for the Android app). Empty = no cross-origin access: no CORS header is ever sent.
    std::vector<std::string> cors_origins;
    // Checked after the route is found and before its handler runs. Return a response to stop the request
    // (for example 401), or nothing to let it through. Empty = no check.
    std::function<std::optional<ApiResponse>(const ApiRequest&)> guard;
    // Sign-in on: who is asking (a user id), and where owners are kept. When both are set, each person sees only
    // their own lessons, podcasts, sessions, conversations and images (see api/ownership.hpp).
    std::function<std::optional<std::string>(const ApiRequest&)> identify;
    std::shared_ptr<storage::IOwnershipRepository> ownership;
};

class ApiGateway {
public:
    ApiGateway(
        Router router, GatewayOptions options,
        RateLimiter::Clock clock = [] { return std::chrono::steady_clock::now(); });

    [[nodiscard]] ApiResponse handle(ApiRequest request);

    [[nodiscard]] const GatewayOptions& options() const noexcept { return options_; }
    // What the transport must accept before routing: the default or the biggest per-route limit.
    [[nodiscard]] std::size_t transport_body_limit() const noexcept { return transport_limit_; }

private:
    Router router_;
    GatewayOptions options_;
    std::size_t transport_limit_;
    RateLimiter limiter_;
};

}  // namespace podclass::api
