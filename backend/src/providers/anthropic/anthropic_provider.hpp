// anthropic_provider.hpp - ILLMProvider for Claude through the Anthropic Messages API.
// POST {base_url}/v1/messages with "x-api-key". The key comes from ANTHROPIC_API_KEY and is never logged.
#pragma once

#include <memory>
#include <nlohmann/json.hpp>
#include <string>
#include <string_view>

#include "providers/http_client.hpp"
#include "providers/llm_provider.hpp"

namespace podclass::providers::anthropic {

struct AnthropicConfig {
    std::string base_url = "https://api.anthropic.com";
    std::string api_key;
    std::string model = "claude-haiku-5-5";  // the fast, low-cost model
    std::chrono::milliseconds timeout{60'000};
};

[[nodiscard]] nlohmann::json build_request_body(const AnthropicConfig& config, const LlmRequest& request);
[[nodiscard]] Result<LlmResponse> parse_response(int http_status, std::string_view body, std::string_view requested_model);

class AnthropicProvider final : public ILLMProvider {
public:
    AnthropicProvider(AnthropicConfig config, std::shared_ptr<IHttpClient> http);
    [[nodiscard]] std::string_view name() const noexcept override { return "claude"; }
    [[nodiscard]] bool supports_images() const noexcept override { return true; }
    Result<LlmResponse> complete(const LlmRequest& request, std::stop_token token) override;

private:
    AnthropicConfig config_;
    std::shared_ptr<IHttpClient> http_;
};

}  // namespace podclass::providers::anthropic
