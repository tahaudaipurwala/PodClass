#include "api/claim_routes.hpp"

namespace podclass::api {

void register_claim_routes(Router& router, std::shared_ptr<services::ClaimService> service) {
    router.add(Route{Method::Post, "/api/v1/claims/check", [service](const ApiRequest& request) {
                         const auto body = nlohmann::json::parse(request.body, nullptr, false);
                         const auto str = [&](const char* key, const char* fallback) {
                             return body.is_object() && body.contains(key) && body[key].is_string() ? body[key].get<std::string>() : std::string(fallback);
                         };
                         if (!body.is_object() || !body.contains("text") || !body["text"].is_string()) {
                             return error_response(400, "invalid_argument", "send {\"text\": \"...\", \"source\": \"...\"}", false, request.request_id);
                         }
                         const std::string text = str("text", ""), source = str("source", "");
                         auto result = service->check(text, source, str("language", "en"), request.server_stop);
                         if (!result) return error_response(result.error(), request.request_id);
                         nlohmann::json claims = nlohmann::json::array();
                         for (const auto& c : *result) claims.push_back({{"claim", c.claim}, {"verdict", c.verdict}, {"quote", c.quote}, {"note", c.note}});
                         const bool with_source = source.find_first_not_of(" \n\r\t") != std::string::npos;
                         auto response = json_response(200, {{"claims", claims}, {"checked_against_source", with_source}});
                         response.headers.emplace_back("Cache-Control", "no-store");
                         return response;
                     },
                     {"application/json"}});
}

}  // namespace podclass::api
