#include "providers/gemini/gemini_provider.hpp"

#include <algorithm>
#include "util/call_log.hpp"

#include <algorithm>
#include <cstddef>
#include <thread>
#include <utility>
#include <vector>

#include "util/base64.hpp"

namespace podclass::providers::gemini {
namespace {

using nlohmann::json;

// Provider error messages are shown in logs and may reach the UI; keep them short.
constexpr std::size_t kMaxProviderMessage = 300;

std::string truncate(std::string_view s) {
    if (s.size() <= kMaxProviderMessage) {
        return std::string(s);
    }
    return std::string(s.substr(0, kMaxProviderMessage)) + "...";
}

// Gemini errors look like {"error":{"code":429,"message":"...","status":"RESOURCE_EXHAUSTED"}}.
std::string provider_error_message(const json& body) {
    if (body.is_object() && body.contains("error") && body["error"].is_object()) {
        const auto& err = body["error"];
        std::string status = err.value("status", "");
        std::string message = err.value("message", "");
        return truncate(status.empty() ? message : status + ": " + message);
    }
    return {};
}

Error http_status_error(int status, const std::string& detail) {
    const std::string suffix = detail.empty() ? "" : " (" + detail + ")";
    const std::string prefix = "Gemini HTTP " + std::to_string(status);
    switch (status) {
        case 400:
            return {ErrorCode::InvalidArgument, prefix + ": request rejected" + suffix};
        case 401:
        case 403:
            return {ErrorCode::ProviderUnavailable,
                    prefix + ": Google did not accept the key. Create a new key in Google AI Studio (a new project helps), open the key's "
                                 "detail view and use \"Copy key\" (the list shows only a shortened value; a new AQ. key is 53 characters), "
                                 "put it in backend/.env as GEMINI_API_KEY=... and restart" +
                        suffix};
        case 404:
            return {ErrorCode::ProviderUnavailable,
                    prefix + ": model not found; check PODCLASS_GEMINI_MODEL" + suffix};
        case 429:
            return {ErrorCode::RateLimited, prefix + ": free-tier rate limit reached" + suffix};
        case 504:
            return {ErrorCode::Timeout, prefix + ": provider timed out" + suffix};
        default:
            return {ErrorCode::ProviderUnavailable, prefix + suffix};
    }
}

int int_or_zero(const json& obj, const char* key) {
    if (obj.is_object() && obj.contains(key) && obj[key].is_number_integer()) {
        return obj[key].get<int>();
    }
    return 0;
}

}  // namespace

json build_request_body(const LlmRequest& request) {
    // Pictures first, then the text, as Google's vision examples do.
    json parts = json::array();
    for (const auto& image : request.images) {
        parts.push_back({{"inlineData", {{"mimeType", image.mime_type}, {"data", util::base64_encode(image.bytes)}}}});
    }
    parts.push_back({{"text", request.user_content}});
    json body = {
        // Trusted instructions travel separately from untrusted content: one
        // layer of the prompt-injection defence (SECURITY_AND_PRIVACY.md §5).
        {"systemInstruction", {{"parts", json::array({{{"text", request.system_instruction}}})}}},
        {"contents", json::array({{{"role", "user"},
                                   {"parts", std::move(parts)}}})},
        {"generationConfig",
         {{"temperature", request.temperature}, {"maxOutputTokens", request.max_output_tokens}}},
    };
    if (request.response_schema) {
        // Structured output. These are the field names the official SDKs send
        // (response_mime_type / response_json_schema). Google's REST page also
        // shows a newer generationConfig.responseFormat.text form; the first
        // live call (Phase 2, Task 2) confirms which this API version accepts.
        body["generationConfig"]["responseMimeType"] = "application/json";
        body["generationConfig"]["responseJsonSchema"] = *request.response_schema;
    }
    return body;
}

Result<LlmResponse> parse_response(int http_status, std::string_view body_text,
                                   std::string_view requested_model) {
    const json body = json::parse(body_text, nullptr, /*allow_exceptions=*/false);

    if (http_status < 200 || http_status >= 300) {
        return http_status_error(
            http_status, body.is_discarded() ? std::string{} : provider_error_message(body));
    }
    if (body.is_discarded() || !body.is_object()) {
        return Error{ErrorCode::ProviderUnavailable, "Gemini returned a body that is not JSON"};
    }

    // The prompt itself was refused by the safety filters: no candidates at all.
    if (body.contains("promptFeedback") && body["promptFeedback"].contains("blockReason")) {
        return Error{ErrorCode::ContentBlocked,
                     "Gemini blocked the prompt: " +
                         body["promptFeedback"]["blockReason"].get<std::string>()};
    }

    if (!body.contains("candidates") || !body["candidates"].is_array() ||
        body["candidates"].empty()) {
        return Error{ErrorCode::ParseError, "Gemini returned no candidates"};
    }
    const json& candidate = body["candidates"][0];
    const std::string finish = candidate.value("finishReason", "");

    if (finish == "SAFETY" || finish == "PROHIBITED_CONTENT" || finish == "BLOCKLIST" ||
        finish == "SPII" || finish == "RECITATION") {
        return Error{ErrorCode::ContentBlocked, "Gemini stopped the answer: " + finish};
    }
    if (finish == "MAX_TOKENS") {
        // A cut-off JSON lesson is unusable; the caller may retry with fewer segments.
        return Error{ErrorCode::ParseError, "Gemini answer was cut off at the token limit"};
    }

    // The answer may be split over several parts; join the text parts.
    std::string text;
    if (candidate.contains("content") && candidate["content"].contains("parts") &&
        candidate["content"]["parts"].is_array()) {
        for (const auto& part : candidate["content"]["parts"]) {
            // Skip "thought" parts some models return alongside the answer.
            if (part.contains("text") && part["text"].is_string() &&
                !part.value("thought", false)) {
                text += part["text"].get<std::string>();
            }
        }
    }
    if (text.empty()) {
        return Error{ErrorCode::ParseError, "Gemini returned an empty answer (finishReason: " +
                                                (finish.empty() ? std::string("none") : finish) +
                                                ")"};
    }

    LlmResponse out;
    out.text = std::move(text);
    out.model = body.value("modelVersion", std::string(requested_model));
    out.finish_reason = finish;
    if (body.contains("usageMetadata")) {
        out.input_tokens = int_or_zero(body["usageMetadata"], "promptTokenCount");
        out.output_tokens = int_or_zero(body["usageMetadata"], "candidatesTokenCount");
    }
    return out;
}

GeminiProvider::GeminiProvider(GeminiConfig config, std::shared_ptr<IHttpClient> http)
    : config_(std::move(config)), http_(std::move(http)) {}

bool GeminiProvider::acquire(bool long_lane, std::stop_token token) {
    const int lane = long_lane ? 1 : 0;
    const int limit = long_lane ? config_.max_long_calls : config_.max_quick_calls;
    if (limit <= 0) return true;
    std::unique_lock lock(gate_mutex_);
    if (running_[lane] >= limit) {
        ++waiting_[lane];
        util::CallLog::instance().record("language model", long_lane ? "long" : "quick",
                                         "waiting for a free turn (" + std::to_string(running_[lane]) + " running, " +
                                             std::to_string(waiting_[lane]) + " waiting)", 0);
        const bool ok = gate_cv_.wait_for(lock, token, config_.max_queue_wait, [&] { return running_[lane] < limit; });
        --waiting_[lane];
        if (!ok) return false;
    }
    ++running_[lane];
    return true;
}

void GeminiProvider::release(bool long_lane) {
    const int lane = long_lane ? 1 : 0;
    if ((long_lane ? config_.max_long_calls : config_.max_quick_calls) <= 0) return;
    {
        std::lock_guard lock(gate_mutex_);
        --running_[lane];
    }
    gate_cv_.notify_all();
}

Result<LlmResponse> GeminiProvider::complete(const LlmRequest& request, std::stop_token token) {
    if (token.stop_requested()) {
        return Error{ErrorCode::Cancelled, "cancelled before calling Gemini"};
    }
    if (config_.api_key.empty()) {
        return Error{ErrorCode::ProviderUnavailable, "GEMINI_API_KEY is not set"};
    }
    const bool long_lane = request.response_schema.has_value() && !request.quick;
    if (!acquire(long_lane, token)) {
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "cancelled while waiting for a free turn"};
        return Error{ErrorCode::Timeout, "Gemini was busy with other requests for too long (waited " +
                                             std::to_string(config_.max_queue_wait.count()) + " seconds for a turn)"};
    }
    struct Turn {
        GeminiProvider* self; bool lane;
        ~Turn() { self->release(lane); }
    } turn{this, long_lane};

    HttpRequest http_request;
    http_request.method = "POST";
    // The key goes in a header, not in the URL (?key=...), so it can't leak
    // through URL logging.
    http_request.headers = {{"Content-Type", "application/json"},
                            {"x-goog-api-key", config_.api_key}};
    json base_body = build_request_body(request);
    int output_limit = request.max_output_tokens;
    http_request.timeout = config_.timeout;

    std::vector<std::string> models{config_.model};
    for (const auto& m : config_.fallback_models) {
        if (!m.empty() && std::find(models.begin(), models.end(), m) == models.end()) {
            models.push_back(m);
        }
    }

    // A chat answer (no response schema) should come in seconds: ask the light model first and give up on a silent
    // model after 25 s, so the next one answers instead of the person waiting a minute and a half.
    if (!long_lane) {
        std::stable_partition(models.begin(), models.end(), [](const std::string& m) { return m.find("lite") != std::string::npos; });
    }
    Error last{ErrorCode::ProviderUnavailable, "Gemini was not called"};
    const auto began = std::chrono::steady_clock::now();
    // Interactive answers (live call, agent, tutor questions) get 30 s in total, not the lesson budget of minutes.
    const std::chrono::seconds budget = long_lane ? std::chrono::duration_cast<std::chrono::seconds>(config_.total_budget) : std::min<std::chrono::seconds>(std::chrono::duration_cast<std::chrono::seconds>(config_.total_budget), std::chrono::seconds(30));
    for (std::size_t mi = 0; mi < models.size(); ++mi) {
        const auto& model = models[mi];
        http_request.url = config_.base_url + "/models/" + model + ":generateContent";
        const auto body_for = [&](bool with_thinking) {
            json b = base_body;
            if (with_thinking) {
                if (model.rfind("gemini-2.5", 0) == 0) {
                    b["generationConfig"]["thinkingConfig"] = {{"thinkingBudget", 0}};
                } else {
                    // Step 0 asks for the least thinking ("minimal"), step 1 for "low"; a model that rejects a
                    // step makes us fall back to the next, and finally to no setting at all.
                    b["generationConfig"]["thinkingConfig"] = {{"thinkingLevel", thinking_step_.load() == 0 ? "minimal" : "low"}};
                }
            }
            // A big response schema can make constrained decoding very slow on some models. The prompt already
            // spells out the format and our validator checks it, so after one timeout the schema is dropped.
            if (schema_slow_.load()) b["generationConfig"].erase("responseJsonSchema");
            return b.dump();
        };
        bool with_thinking = config_.low_thinking && thinking_step_.load() < 2;
        std::size_t attempt = 0;
        for (;;) {
            http_request.body = body_for(with_thinking);
            // One overall budget for the whole request, however many models and retries it takes, so a stuck
            // service fails in about two minutes with a clear message instead of ten minutes of silent waiting.
            const auto spent = std::chrono::steady_clock::now() - began;
            if (spent >= budget) {
                return Error{ErrorCode::Timeout, "Gemini did not answer within " +
                                                     std::to_string(budget.count()) +
                                                     " seconds in total (" + last.message + ")"};
            }
            auto limit = config_.timeout;
            if (!long_lane) limit = std::min<std::chrono::milliseconds>(limit, config_.quick_timeout);
            if (base_body["generationConfig"].contains("responseJsonSchema") && !schema_slow_.load()) {
                limit = std::min<std::chrono::milliseconds>(limit, std::chrono::seconds(50));  // fail over to no-schema sooner
            }
            http_request.timeout = std::min<std::chrono::milliseconds>(
                limit, std::chrono::duration_cast<std::chrono::milliseconds>(budget - spent));
            util::CallTimer timer("language model", model);
            auto response = http_->send(http_request, token);
            timer.outcome(!response ? "failed: " + response.error().message.substr(0, 80)
                                    : (response->status >= 200 && response->status < 300 ? "ok" : "HTTP " + std::to_string(response->status)));
            if (token.stop_requested()) {
                return Error{ErrorCode::Cancelled, "cancelled while Gemini was answering"};
            }
            if (!response) {
                last = std::move(response).error();
                if (last.code == ErrorCode::Timeout && base_body["generationConfig"].contains("responseJsonSchema") && !schema_slow_.load()) {
                    schema_slow_.store(true);  // retry this model once without the schema (and remember)
                    util::CallLog::instance().record("language model", model, "no answer with a response schema: retrying without it", 0);
                    http_request.body = body_for(with_thinking);
                    continue;
                }
                break;  // slow or unreachable: do not wait again on the same model, try the next one
            }
            const int status = response->status;
            if (status == 400 && with_thinking && response->body.find("hink") != std::string::npos) {
                const int step = thinking_step_.fetch_add(1) + 1;  // minimal -> low -> none
                with_thinking = step < 2;
                http_request.body = body_for(with_thinking);
                continue;
            }
            auto parsed = parse_response(status, response->body, model);
            if (parsed) {
                return parsed;
            }
            last = std::move(parsed).error();
            if (last.code == ErrorCode::ParseError && last.message.find("token limit") != std::string::npos && output_limit < 32768) {
                // Thinking models spend part of the limit on reasoning: give the answer more room and ask again.
                output_limit = std::min(32768, output_limit * 2);
                base_body["generationConfig"]["maxOutputTokens"] = output_limit;
                continue;
            }
            if (mi > 0) {
                last.message += " [model " + model + "]";
            }
            const bool overloaded = status == 429 || status == 500 || status == 502 || status == 503;
            if (overloaded && attempt < config_.retry_waits.size()) {
                std::this_thread::sleep_for(config_.retry_waits[attempt]);
                ++attempt;
                continue;
            }
            if (overloaded || status == 504 || status == 404) {
                break;  // next model
            }
            return last;  // 400/401/403/404 on the main model, or an unusable answer: another model won't help
        }
    }
    return last;
}

}  // namespace podclass::providers::gemini
