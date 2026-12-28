#include "providers/openai_compat/openai_compat_provider.hpp"

#include <utility>

namespace podclass::providers::openai_compat {
namespace {

using nlohmann::json;

std::string truncate(std::string s) {
    constexpr std::size_t kMax = 300;
    if (s.size() > kMax) {
        s.resize(kMax);
        s += "...";
    }
    return s;
}

void strict_walk(json& node) {
    if (node.is_object()) {
        for (const char* key : {"$schema", "minLength", "maxLength", "minItems", "maxItems"}) {
            node.erase(key);
        }
        if (node.value("type", "") == "object" && node.contains("properties")) {
            node["additionalProperties"] = false;
            json required = json::array();
            for (const auto& [key, value] : node["properties"].items()) {
                required.push_back(key);
            }
            node["required"] = required;
        }
        for (auto& [key, value] : node.items()) {
            strict_walk(value);
        }
    } else if (node.is_array()) {
        for (auto& item : node) {
            strict_walk(item);
        }
    }
}

std::string provider_message(const json& body) {
    if (body.is_object() && body.contains("error") && body["error"].is_object()) {
        const auto& e = body["error"];
        const std::string type = e.value("type", "");
        const std::string message = e.value("message", "");
        return truncate(type.empty() ? message : type + ": " + message);
    }
    return {};
}

}  // namespace

json make_strict_schema(json schema) {
    strict_walk(schema);
    return schema;
}

json build_request_body(const OpenAiCompatConfig& config, const LlmRequest& request) {
    json body = {
        {"model", config.model},
        {"messages", json::array({{{"role", "system"}, {"content", request.system_instruction}},
                                  {{"role", "user"}, {"content", request.user_content}}})},
        {"temperature", request.temperature},
        {"max_tokens", request.max_output_tokens},
        {"stream", false},
    };
    if (request.response_schema) {
        body["response_format"] = {{"type", "json_schema"},
                                   {"json_schema",
                                    {{"name", "podclass_response"},
                                     {"strict", true},
                                     {"schema", make_strict_schema(*request.response_schema)}}}};
    }
    return body;
}

Result<LlmResponse> parse_response(int status, std::string_view body_text,
                                   std::string_view provider_name,
                                   std::string_view requested_model) {
    const std::string who(provider_name);
    const json body = json::parse(body_text, nullptr, false);
    if (status < 200 || status >= 300) {
        const std::string detail = body.is_discarded() ? std::string{} : provider_message(body);
        const std::string suffix = detail.empty() ? "" : " (" + detail + ")";
        const std::string prefix = who + " HTTP " + std::to_string(status);
        switch (status) {
            case 400:
            case 422:
                return Error{ErrorCode::InvalidArgument, prefix + ": request rejected" + suffix};
            case 401:
            case 403:
                return Error{ErrorCode::ProviderUnavailable,
                             prefix + ": API key missing, invalid or not permitted" + suffix};
            case 404:
                return Error{ErrorCode::ProviderUnavailable,
                             prefix + ": model or endpoint not found" + suffix +
                                 (who == "local" ? ". Run `ollama list` and set PODCLASS_LOCAL_LLM_MODEL in backend\\.env to a model it shows" : "")};
            case 429:
                return Error{ErrorCode::RateLimited, prefix + ": rate limit reached" + suffix};
            case 504:
                return Error{ErrorCode::Timeout, prefix + ": provider timed out" + suffix};
            default:
                return Error{ErrorCode::ProviderUnavailable, prefix + suffix};
        }
    }
    if (body.is_discarded() || !body.is_object()) {
        return Error{ErrorCode::ProviderUnavailable, who + " returned a body that is not JSON"};
    }
    if (!body.contains("choices") || !body["choices"].is_array() || body["choices"].empty()) {
        return Error{ErrorCode::ParseError, who + " returned no choices"};
    }
    const json& choice = body["choices"][0];
    const std::string finish = choice.value("finish_reason", "");
    if (finish == "content_filter") {
        return Error{ErrorCode::ContentBlocked, who + " filtered the answer"};
    }
    if (finish == "length") {
        return Error{ErrorCode::ParseError, who + " answer was cut off at the token limit"};
    }
    std::string text;
    if (choice.contains("message") && choice["message"].contains("content") &&
        choice["message"]["content"].is_string()) {
        text = choice["message"]["content"].get<std::string>();
    }
    if (text.empty()) {
        return Error{ErrorCode::ParseError, who + " returned an empty answer"};
    }
    LlmResponse out;
    out.text = std::move(text);
    out.model = body.value("model", std::string(requested_model));
    out.finish_reason = finish;
    if (body.contains("usage") && body["usage"].is_object()) {
        out.input_tokens = body["usage"].value("prompt_tokens", 0);
        out.output_tokens = body["usage"].value("completion_tokens", 0);
    }
    return out;
}

OpenAiCompatProvider::OpenAiCompatProvider(OpenAiCompatConfig config,
                                           std::shared_ptr<IHttpClient> http)
    : config_(std::move(config)), http_(std::move(http)) {}

// With no model named, ask the server (GET {base}/models) and use the first one it lists. Not cached on failure,
// so installing a model after the server started works on the next request.
Result<std::string> OpenAiCompatProvider::resolve_model(std::stop_token token) {
    {
        const std::lock_guard lock(model_mutex_);
        if (!resolved_model_.empty()) return resolved_model_;
    }
    HttpRequest list;
    list.method = "GET";
    list.url = config_.base_url + "/models";
    list.timeout = std::chrono::seconds(5);
    auto response = http_->send(list, token);
    if (!response) {
        return Error{ErrorCode::ProviderUnavailable,
                     config_.provider_name + " is not running. Install Ollama (https://ollama.com), start it, and run `ollama pull llama3.2`"};
    }
    const json body = json::parse(response->body, nullptr, false);
    if (response->status >= 200 && response->status < 300 && body.is_object() && body.contains("data") &&
        body["data"].is_array()) {
        for (const auto& m : body["data"]) {
            if (m.is_object() && m.contains("id") && m["id"].is_string()) {
                const std::lock_guard lock(model_mutex_);
                resolved_model_ = m["id"].get<std::string>();
                return resolved_model_;
            }
        }
    }
    return Error{ErrorCode::ProviderUnavailable,
                 config_.provider_name + " has no model installed. Run `ollama pull llama3.2`, then try again"};
}

Result<LlmResponse> OpenAiCompatProvider::complete(const LlmRequest& request,
                                                   std::stop_token token) {
    if (token.stop_requested()) {
        return Error{ErrorCode::Cancelled, "cancelled before calling " + config_.provider_name};
    }
    if (!request.images.empty()) {
        return Error{ErrorCode::InvalidArgument, config_.provider_name + " cannot read images"};
    }
    if (config_.require_api_key && config_.api_key.empty()) {
        return Error{ErrorCode::ProviderUnavailable, config_.provider_name + " API key is not set"};
    }
    HttpRequest http_request;
    http_request.url = config_.base_url + "/chat/completions";
    http_request.headers = {{"Content-Type", "application/json"}};
    if (!config_.api_key.empty()) {
        http_request.headers.emplace_back("Authorization", "Bearer " + config_.api_key);
    }
    OpenAiCompatConfig effective = config_;
    if (effective.model.empty()) {
        auto model = resolve_model(token);
        if (!model) return std::move(model).error();
        effective.model = std::move(model).value();
    }
    http_request.body = build_request_body(effective, request).dump();

    auto response = http_->send(http_request, token);
    if (!response) {
        return std::move(response).error();
    }
    if (token.stop_requested()) {
        return Error{ErrorCode::Cancelled,
                     "cancelled while " + config_.provider_name + " answered"};
    }
    if (response->status == 404 && config_.model.empty()) {  // the model we found was removed: look again next time
        const std::lock_guard lock(model_mutex_);
        resolved_model_.clear();
    }
    return parse_response(response->status, response->body, config_.provider_name, effective.model);
}

}  // namespace podclass::providers::openai_compat
