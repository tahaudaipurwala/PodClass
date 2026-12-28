#include "app/provider_factory.hpp"

#include <algorithm>
#include <chrono>
#include <iostream>
#include <thread>
#include <vector>

#include "providers/anthropic/anthropic_provider.hpp"
#include "providers/fallback_llm_provider.hpp"
#include "providers/gemini/gemini_provider.hpp"
#include "providers/gemini/gemini_stt_engine.hpp"
#include "providers/gemini/gemini_tts_engine.hpp"
#include "providers/routed_tts_engine.hpp"
#include "providers/openai_compat/openai_compat_provider.hpp"
#include "transport/https_client.hpp"

#ifdef PODCLASS_WITH_SHERPA
#include "providers/sherpa/sherpa_stt_engine.hpp"
#include "providers/sherpa/sherpa_tts_engine.hpp"
#endif

#include <iostream>

namespace podclass::app {

std::shared_ptr<providers::IHttpClient> make_http_client(const config::Settings& settings) {
    transport::HttpsClientOptions options;
    options.proxy = settings.https_proxy;
    options.ca_cert_file = settings.ca_cert_file;
    return std::make_shared<transport::HttpsClient>(options);
}

std::shared_ptr<providers::ILLMProvider> make_custom_provider(const CustomConnection& custom, const config::Settings& settings,
                                                              std::shared_ptr<providers::IHttpClient> http) {
    if (custom.kind == "gemini") {
        providers::gemini::GeminiConfig gemini;
        gemini.api_key = custom.api_key;
        if (!custom.model.empty()) gemini.model = custom.model;
        if (!custom.base_url.empty()) gemini.base_url = custom.base_url;
        gemini.timeout = std::chrono::seconds(settings.llm_timeout_seconds);
        gemini.max_long_calls = settings.llm_long_calls;
        gemini.max_quick_calls = settings.llm_quick_calls;
        return std::make_shared<providers::gemini::GeminiProvider>(gemini, std::move(http));
    }
    providers::openai_compat::OpenAiCompatConfig config;
    config.provider_name = "your-ai";
    config.base_url = custom.base_url;
    config.api_key = custom.api_key;
    config.require_api_key = !custom.api_key.empty();  // a local model needs none
    config.model = custom.model;
    return std::make_shared<providers::openai_compat::OpenAiCompatProvider>(config, std::move(http));
}

LlmChain make_llm_chain(const config::Settings& settings,
                        std::shared_ptr<providers::IHttpClient> http,
                        const std::optional<CustomConnection>& custom) {
    std::vector<std::shared_ptr<providers::ILLMProvider>> chain;
    std::string names;
    auto add = [&](std::shared_ptr<providers::ILLMProvider> p, const std::string& label) {
        chain.push_back(std::move(p));
        names += label + " ";
    };
    if (custom) {  // the person's own choice goes first; the server's own keys stay as the backup
        add(make_custom_provider(*custom, settings, http), "your-ai");
    }
    const std::chrono::seconds queue_wait{30};  // never sit in a queue for minutes: the next provider takes over
    auto make = [&](const std::string& id) -> std::shared_ptr<providers::ILLMProvider> {
        if (id == "gemini" && !settings.gemini_api_key.empty()) {
            providers::gemini::GeminiConfig gemini;
            gemini.api_key = settings.gemini_api_key;
            gemini.model = settings.gemini_model;
            gemini.base_url = settings.gemini_base_url;
            gemini.low_thinking = settings.gemini_low_thinking;
            gemini.fallback_models = settings.gemini_fallback_models;
            gemini.timeout = std::chrono::seconds(settings.llm_timeout_seconds);
            gemini.max_long_calls = settings.llm_long_calls;
            gemini.max_quick_calls = settings.llm_quick_calls;
            gemini.max_queue_wait = queue_wait;
            return std::make_shared<providers::gemini::GeminiProvider>(gemini, http);
        }
        if (id == "groq" && !settings.groq_api_key.empty()) {
            providers::openai_compat::OpenAiCompatConfig groq;
            groq.api_key = settings.groq_api_key;
            groq.model = settings.groq_model;
            return std::make_shared<providers::openai_compat::OpenAiCompatProvider>(groq, http);
        }
        if ((id == "claude" || id == "anthropic") && !settings.anthropic_api_key.empty()) {
            providers::anthropic::AnthropicConfig claude;
            claude.api_key = settings.anthropic_api_key;
            claude.model = settings.anthropic_model;
            claude.timeout = std::chrono::seconds(settings.llm_timeout_seconds);
            return std::make_shared<providers::anthropic::AnthropicProvider>(claude, http);
        }
        if (id == "openai" && !settings.openai_api_key.empty()) {
            providers::openai_compat::OpenAiCompatConfig openai;
            openai.provider_name = "openai";
            openai.base_url = "https://api.openai.com/v1";
            openai.api_key = settings.openai_api_key;
            openai.model = settings.openai_model;
            return std::make_shared<providers::openai_compat::OpenAiCompatProvider>(openai, http);
        }
        if (id == "local" && !settings.local_llm_url.empty()) {  // Ollama, LM Studio, llama-server
            providers::openai_compat::OpenAiCompatConfig local;
            local.provider_name = "local";
            local.base_url = settings.local_llm_url;
            local.require_api_key = false;
            local.model = settings.local_llm_model;
            return std::make_shared<providers::openai_compat::OpenAiCompatProvider>(local, http);
        }
        return nullptr;
    };
    std::vector<std::string> order = settings.llm_order;
    for (const char* id : {"groq", "gemini", "openai", "claude", "local"}) {  // default order when PODCLASS_LLM_ORDER is unset; Ollama ("local") is always the last resort
        if (std::find(order.begin(), order.end(), id) == order.end()) order.emplace_back(id);
    }
    std::vector<std::string> used;
    for (const auto& id : order) {
        if (std::find(used.begin(), used.end(), id) != used.end()) continue;
        if (auto provider = make(id)) {
            used.push_back(id);
            add(std::move(provider), id);
        }
    }
    LlmChain out;
    if (chain.empty()) {
        return out;
    }
    names.pop_back();  // the trailing space
    out.description = chain.size() > 1 ? "provider chain (" + names + ")" : names;
    providers::FallbackOptions options;
    options.hedge_quick = std::chrono::seconds(settings.llm_hedge_seconds);
    options.hedge_long = std::chrono::seconds(std::max(settings.llm_hedge_seconds * 3, 30));
    out.provider = std::make_shared<providers::FallbackLlmProvider>(std::move(chain), options);
    return out;
}

namespace {
Result<std::unique_ptr<providers::ITTSEngine>> make_local_tts(const config::Settings& settings) {
#ifdef PODCLASS_WITH_SHERPA
    if (settings.tts_model_dir.empty() && settings.voice_packs_dir.empty()) {
        return Error{ErrorCode::InvalidArgument,
                     "PODCLASS_TTS_MODEL_DIR is not set. Download kokoro-multi-lang-v1_0 (see "
                     "docs/learning/phase-6-task-2.md) and point this setting at the unpacked folder."};
    }
    providers::SherpaTtsConfig config;
    config.model_dir = settings.tts_model_dir;
    config.packs_dir = settings.voice_packs_dir;
    config.lexicon = settings.tts_lexicon;
    // Local voices are computed one sentence at a time, so more threads per sentence is the speed-up that is safe:
    // half the machine's cores (2 to 6). The old fixed 2 left most of a modern PC idle while a podcast was voiced.
    config.num_threads = static_cast<int>(std::clamp(std::thread::hardware_concurrency() / 2U, 2U, 6U));
    // Hindi needs espeak-ng. Without it English still works and Hindi lessons stay text-only.
    if (auto phonemizer = providers::make_espeak_phonemizer(settings.espeak_path.empty() ? "espeak-ng"
                                                                                         : settings.espeak_path)) {
        config.phonemizer = std::move(phonemizer).value();
    } else if (!settings.espeak_path.empty()) {
        return phonemizer.error();  // the user named a program and it does not work: say so
    }
    return providers::make_sherpa_tts_engine(config);
#else
    (void)settings;
    return Error{ErrorCode::InvalidArgument,
                 "this build has no speech engine. Rebuild with -DPODCLASS_WITH_SHERPA=ON "
                 "-DSHERPA_ONNX_ROOT=<folder> (see docs/learning/phase-2-task-5.md)."};
#endif
}
}  // namespace

Result<std::unique_ptr<providers::ITTSEngine>> make_tts(const config::Settings& settings,
                                                        std::shared_ptr<providers::IHttpClient> http) {
    std::vector<std::shared_ptr<providers::ITTSEngine>> engines;
    if (!settings.tts_model_dir.empty() || !settings.voice_packs_dir.empty()) {
        auto local = make_local_tts(settings);
        if (local) {
            engines.push_back(std::shared_ptr<providers::ITTSEngine>(std::move(local).value()));
        } else if (!(settings.cloud_voice && !settings.gemini_api_key.empty() && http != nullptr)) {
            return local.error();  // no cloud voice to fall back on: say out loud why there is no voice
        } else {
            std::cerr << "warning: local voices are off (" << local.error().message
                      << "). Speaking through Google cloud voices instead.\n";
        }
    }
    if (settings.cloud_voice && !settings.gemini_api_key.empty() && http != nullptr) {
        providers::gemini::GeminiTtsConfig cloud;
        cloud.api_key = settings.gemini_api_key;
        cloud.model = settings.gemini_tts_model;
        cloud.base_url = settings.gemini_base_url;
        cloud.timeout = std::chrono::seconds(settings.llm_timeout_seconds);
        engines.push_back(std::make_shared<providers::gemini::GeminiTtsEngine>(cloud, std::move(http)));
    }
    if (engines.empty()) {
        return Error{ErrorCode::InvalidArgument,
                     "no voice is set up: set PODCLASS_TTS_MODEL_DIR / PODCLASS_VOICE_PACKS_DIR (local voices) or "
                     "GEMINI_API_KEY (cloud voices)"};
    }
    return std::unique_ptr<providers::ITTSEngine>(new providers::RoutedTtsEngine(std::move(engines)));
}

Result<std::unique_ptr<providers::ISTTEngine>> make_stt(const config::Settings& settings,
                                                        std::shared_ptr<providers::IHttpClient> http) {
    std::vector<std::shared_ptr<providers::ISTTEngine>> engines;
    std::string local_problem;
    if (!settings.stt_model_dir.empty()) {
#ifdef PODCLASS_WITH_SHERPA
        providers::SherpaSttConfig config;
        config.model_dir = settings.stt_model_dir;
        auto local = providers::make_sherpa_stt_engine(config);
        if (local) {
            engines.push_back(std::shared_ptr<providers::ISTTEngine>(std::move(local).value()));
        } else {
            local_problem = local.error().message;
        }
#else
        local_problem = "this build has no local speech engine (rebuild with -DPODCLASS_WITH_SHERPA=ON)";
#endif
    }
    const bool cloud = settings.cloud_voice && !settings.gemini_api_key.empty() && http != nullptr;
    if (cloud) {
        providers::gemini::GeminiSttConfig c;
        c.api_key = settings.gemini_api_key;
        c.models = {settings.gemini_model};
        for (const auto& m : settings.gemini_fallback_models) c.models.push_back(m);
        c.base_url = settings.gemini_base_url;
        c.timeout = std::chrono::seconds(std::min(settings.llm_timeout_seconds, 90));
        engines.push_back(std::make_shared<providers::gemini::GeminiSttEngine>(std::move(c), std::move(http)));
    }
    if (engines.empty()) {
        return Error{ErrorCode::InvalidArgument, local_problem.empty() ? "no speech-to-text is set up: set PODCLASS_STT_MODEL_DIR or GEMINI_API_KEY"
                                                                       : local_problem};
    }
    if (!local_problem.empty()) std::cerr << "warning: local speech-to-text is off (" << local_problem << "); using Google instead.\n";
    return std::unique_ptr<providers::ISTTEngine>(new providers::gemini::RoutedSttEngine(std::move(engines)));
}

}  // namespace podclass::app
