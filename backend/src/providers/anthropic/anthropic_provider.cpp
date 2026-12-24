#include "providers/anthropic/anthropic_provider.hpp"

#include <utility>

namespace podclass::providers::anthropic {
namespace {

using nlohmann::json;

constexpr const char* kVersion = "2023-06-01";

const std::string kBase64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

std::string base64(const std::string& in) {
    std::string out;
    out.reserve((in.size() + 2) / 3 * 4);
    std::size_t i = 0;
    for (; i + 2 < in.size(); i += 3) {
        const unsigned n = (static_cast<unsigned char>(in[i]) << 16) | (static_cast<unsigned char>(in[i + 1]) << 8) | static_cast<unsigned char>(in[i + 2]);
        out += kBase64[(n >> 18) & 63]; out += kBase64[(n >> 12) & 63]; out += kBase64[(n >> 6) & 63]; out += kBase64[n & 63];
    }
    if (i + 1 == in.size()) {
        const unsigned n = static_cast<unsigned char>(in[i]) << 16;
        out += kBase64[(n >> 18) & 63]; out += kBase64[(n >> 12) & 63]; out += "==";
    } else if (i + 2 == in.size()) {
        const unsigned n = (static_cast<unsigned char>(in[i]) << 16) | (static_cast<unsigned char>(in[i + 1]) << 8);
        out += kBase64[(n >> 18) & 63]; out += kBase64[(n >> 12) & 63]; out += kBase64[(n >> 6) & 63]; out += '=';
    }
    return out;
}

std::string strip_fence(std::string t) {
    // Models sometimes wrap JSON in ```json ... ```; the caller's validator wants the bare JSON.
    const auto first = t.find("```");
    if (first == std::string::npos) return t;
    auto start = t.find('\n', first);
    const auto last = t.rfind("```");
    if (start == std::string::npos || last == std::string::npos || last <= start) return t;
    return t.substr(start + 1, last - start - 1);
}

std::string detail(const json& body) {
    if (body.is_object() && body.contains("error") && body["error"].is_object()) {
        std::string m = body["error"].value("type", "") + ": " + body["error"].value("message", "");
        if (m.size() > 300) m.resize(300);
        return m;
    }
    return {};
}

}  // namespace

json build_request_body(const AnthropicConfig& config, const LlmRequest& request) {
    std::string system = request.system_instruction;
    if (request.response_schema) {
        system += "\n\nReply with ONLY one JSON value that matches this JSON Schema, with no text before or after it and no code fence:\n" + request.response_schema->dump();
    }
    json content = json::array();
    for (const auto& image : request.images) {
        content.push_back({{"type", "image"}, {"source", {{"type", "base64"}, {"media_type", image.mime_type}, {"data", base64(image.bytes)}}}});
    }
    content.push_back({{"type", "text"}, {"text", request.user_content}});
    return {
        {"model", config.model},
        {"max_tokens", request.max_output_tokens},
        {"temperature", request.temperature},
        {"system", system},
        {"messages", json::array({{{"role", "user"}, {"content", content}}})},
    };
}

Result<LlmResponse> parse_response(int status, std::string_view body_text, std::string_view requested_model) {
    const json body = json::parse(body_text, nullptr, false);
    if (status < 200 || status >= 300) {
        const std::string d = body.is_discarded() ? std::string{} : detail(body);
        const std::string suffix = d.empty() ? "" : " (" + d + ")";
        const std::string prefix = "claude HTTP " + std::to_string(status);
        switch (status) {
            case 400: case 413: case 422: return Error{ErrorCode::InvalidArgument, prefix + ": request rejected" + suffix};
            case 401: case 403: return Error{ErrorCode::ProviderUnavailable, prefix + ": API key missing, invalid or not permitted" + suffix};
            case 404: return Error{ErrorCode::ProviderUnavailable, prefix + ": model not found" + suffix};
            case 429: return Error{ErrorCode::RateLimited, prefix + ": rate limit reached" + suffix};
            case 529: case 503: return Error{ErrorCode::ProviderUnavailable, prefix + ": Claude is busy" + suffix};
            case 504: return Error{ErrorCode::Timeout, prefix + ": timed out" + suffix};
            default: return Error{ErrorCode::ProviderUnavailable, prefix + suffix};
        }
    }
    if (body.is_discarded() || !body.is_object()) return Error{ErrorCode::ProviderUnavailable, "claude returned a body that is not JSON"};
    std::string text;
    if (body.contains("content") && body["content"].is_array()) {
        for (const auto& block : body["content"]) {
            if (block.is_object() && block.value("type", "") == "text" && block.contains("text") && block["text"].is_string()) text += block["text"].get<std::string>();
        }
    }
    const std::string stop = body.value("stop_reason", "");
    if (stop == "refusal") return Error{ErrorCode::ContentBlocked, "claude declined to answer"};
    if (stop == "max_tokens") return Error{ErrorCode::ParseError, "claude answer was cut off at the token limit"};
    if (text.empty()) return Error{ErrorCode::ParseError, "claude returned an empty answer"};
    LlmResponse out;
    out.text = strip_fence(std::move(text));
    out.model = body.value("model", std::string(requested_model));
    out.finish_reason = stop;
    if (body.contains("usage") && body["usage"].is_object()) {
        out.input_tokens = body["usage"].value("input_tokens", 0);
        out.output_tokens = body["usage"].value("output_tokens", 0);
    }
    return out;
}

AnthropicProvider::AnthropicProvider(AnthropicConfig config, std::shared_ptr<IHttpClient> http)
    : config_(std::move(config)), http_(std::move(http)) {}

Result<LlmResponse> AnthropicProvider::complete(const LlmRequest& request, std::stop_token token) {
    if (token.stop_requested()) return Error{ErrorCode::Cancelled, "cancelled before calling claude"};
    if (config_.api_key.empty()) return Error{ErrorCode::ProviderUnavailable, "claude API key is not set"};
    HttpRequest http;
    http.url = config_.base_url + "/v1/messages";
    http.headers = {{"Content-Type", "application/json"}, {"x-api-key", config_.api_key}, {"anthropic-version", kVersion}};
    http.body = build_request_body(config_, request).dump();
    http.timeout = config_.timeout;
    auto response = http_->send(http, token);
    if (!response) return std::move(response).error();
    if (token.stop_requested()) return Error{ErrorCode::Cancelled, "cancelled while claude answered"};
    return parse_response(response->status, response->body, config_.model);
}

}  // namespace podclass::providers::anthropic
