#include "api/status_routes.hpp"

#include <gtest/gtest.h>

#include <nlohmann/json.hpp>

#include "api/api_gateway.hpp"
#include "domain/error.hpp"

using namespace podclass;
using namespace podclass::api;

namespace {

class FakeLlm final : public providers::ILLMProvider {
public:
    explicit FakeLlm(bool ok) : ok_(ok) {}
    std::string_view name() const noexcept override { return "fake"; }
    Result<providers::LlmResponse> complete(const providers::LlmRequest&, std::stop_token) override {
        if (!ok_) return Error{ErrorCode::Timeout, "no response before the read timeout (example.com)"};
        providers::LlmResponse r;
        r.text = "hello";
        r.model = "fake-1";
        return r;
    }

private:
    bool ok_;
};

ApiResponse call(const std::string& method_path, bool ok, StatusInfo info = {}) {
    Router router;
    register_status_routes(router, std::move(info), std::make_shared<FakeLlm>(ok));
    const bool post = method_path.starts_with("POST ");
    const auto path = method_path.substr(post ? 5 : 4);
    const auto found = router.find(post ? Method::Post : Method::Get, path);
    EXPECT_EQ(found.kind, Lookup::Kind::Found);
    ApiRequest r;
    r.method = post ? Method::Post : Method::Get;
    r.path = path;
    r.request_id = "req_t";
    return found.route->handler(r);
}

TEST(StatusRoutes, ReportsFactsAndNeverTheKey) {
    StatusInfo info;
    info.gemini_key_set = true;
    info.gemini_model = "m";
    info.llm_providers = {"gemini"};
    info.speech_on = true;
    const auto response = call("GET /api/v1/status", true, info);
    EXPECT_EQ(response.status, 200);
    const auto body = nlohmann::json::parse(response.body);
    EXPECT_TRUE(body["llm"]["gemini_key_set"].get<bool>());
    EXPECT_TRUE(body["speech"]["on"].get<bool>());
    EXPECT_FALSE(body["listening"]["on"].get<bool>());
    EXPECT_EQ(response.body.find("api_key"), std::string::npos);
}

TEST(StatusRoutes, TestLlmReportsSuccessAndTiming) {
    const auto body = nlohmann::json::parse(call("POST /api/v1/status/test-llm", true).body);
    EXPECT_TRUE(body["ok"].get<bool>());
    EXPECT_EQ(body["model"], "fake-1");
    EXPECT_TRUE(body.contains("ms"));
}

TEST(StatusRoutes, TestLlmReportsTheFailureReason) {
    const auto body = nlohmann::json::parse(call("POST /api/v1/status/test-llm", false).body);
    EXPECT_FALSE(body["ok"].get<bool>());
    EXPECT_NE(body["error"].get<std::string>().find("read timeout"), std::string::npos);
}

}  // namespace
