#include "providers/anthropic/anthropic_provider.hpp"

#include <gtest/gtest.h>

namespace {
using namespace podclass;
namespace a = podclass::providers::anthropic;

TEST(Anthropic, BuildsMessagesBodyWithSchemaInSystemAndImage) {
    a::AnthropicConfig config;
    providers::LlmRequest req;
    req.system_instruction = "Teach.";
    req.user_content = "<source_material>x</source_material>";
    req.response_schema = nlohmann::json{{"type", "object"}};
    req.images.push_back({"image/png", std::string("\x01\x02\x03", 3)});
    const auto body = a::build_request_body(config, req);
    EXPECT_EQ(body["model"], "claude-haiku-5-5");
    EXPECT_NE(body["system"].get<std::string>().find("JSON Schema"), std::string::npos);
    EXPECT_EQ(body["messages"][0]["content"][0]["source"]["data"], "AQID");
    EXPECT_EQ(body["messages"][0]["content"][1]["text"], "<source_material>x</source_material>");
}

TEST(Anthropic, ParsesTextAndStripsFence) {
    const auto r = a::parse_response(200, R"({"model":"m","stop_reason":"end_turn","content":[{"type":"text","text":"```json\n{\"a\":1}\n```"}],"usage":{"input_tokens":3,"output_tokens":4}})", "x");
    ASSERT_TRUE(r);
    EXPECT_EQ(r->text, "{\"a\":1}\n");
    EXPECT_EQ(r->output_tokens, 4);
}

TEST(Anthropic, MapsErrors) {
    EXPECT_EQ(a::parse_response(429, "{}", "x").error().code, ErrorCode::RateLimited);
    EXPECT_EQ(a::parse_response(529, "{}", "x").error().code, ErrorCode::ProviderUnavailable);
    EXPECT_EQ(a::parse_response(401, "{}", "x").error().code, ErrorCode::ProviderUnavailable);
    EXPECT_EQ(a::parse_response(400, "{}", "x").error().code, ErrorCode::InvalidArgument);
    EXPECT_EQ(a::parse_response(200, R"({"stop_reason":"max_tokens","content":[{"type":"text","text":"a"}]})", "x").error().code, ErrorCode::ParseError);
}
}  // namespace
