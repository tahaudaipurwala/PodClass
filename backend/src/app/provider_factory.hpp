// provider_factory.hpp - the composition root's helpers: turn Settings into real
// providers. Shared by podclass-cli and podclass_server so both build the same
// Gemini -> Groq -> local chain and the same offline voice.
#pragma once

#include <memory>
#include <optional>
#include <string>

#include "config/settings.hpp"
#include "domain/result.hpp"
#include "providers/http_client.hpp"
#include "providers/llm_provider.hpp"
#include "providers/stt_engine.hpp"
#include "providers/tts_engine.hpp"

namespace podclass::app {

// The AI the person connected in Settings ("Your own AI"): a Gemini key, or anything that speaks the OpenAI chat API
// (OpenAI, Groq, OpenRouter, a local Ollama or LM Studio).
struct CustomConnection {
    std::string kind = "openai";  // "gemini" or "openai"
    std::string base_url;         // openai kind: e.g. http://localhost:11434/v1; gemini kind: empty = Google's address
    std::string model;
    std::string api_key;          // never sent back to the browser, never logged
};

struct LlmChain {
    std::shared_ptr<providers::ILLMProvider> provider;  // null when nothing is configured
    std::string description;                            // e.g. "provider chain (gemini groq )"
};

// Real HTTPS client honouring HTTPS_PROXY and PODCLASS_CA_CERT_FILE.
[[nodiscard]] std::shared_ptr<providers::IHttpClient> make_http_client(
    const config::Settings& settings);

// Gemini (free default) -> Groq (free fallback) -> local llama-server, using
// whichever are configured. `provider` is null if none is.
[[nodiscard]] LlmChain make_llm_chain(const config::Settings& settings,
                                      std::shared_ptr<providers::IHttpClient> http,
                                      const std::optional<CustomConnection>& custom = std::nullopt);

// Just the custom connection, as a provider (used to test it before saving).
[[nodiscard]] std::shared_ptr<providers::ILLMProvider> make_custom_provider(
    const CustomConnection& custom, const config::Settings& settings, std::shared_ptr<providers::IHttpClient> http);

// The offline voice (sherpa-onnx + Kokoro). Errors say exactly what is missing
// (build option, model folder, lexicon).
// Also adds the Google cloud voices when a Gemini key is set and PODCLASS_CLOUD_VOICE is not "off".
[[nodiscard]] Result<std::unique_ptr<providers::ITTSEngine>> make_tts(
    const config::Settings& settings, std::shared_ptr<providers::IHttpClient> http = nullptr);

// Offline speech-to-text (sherpa-onnx Whisper). Errors say what is missing.
[[nodiscard]] Result<std::unique_ptr<providers::ISTTEngine>> make_stt(const config::Settings& settings, std::shared_ptr<providers::IHttpClient> http = nullptr);

}  // namespace podclass::app
