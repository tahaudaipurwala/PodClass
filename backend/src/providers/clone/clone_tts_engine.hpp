// clone_tts_engine.hpp - speaks with an OWN voice (a consented recording) through a separate local "voice add-on"
// service (tools/clone_service, built on Chatterbox, MIT licence). The add-on is optional: with PODCLASS_CLONE_URL
// unset or the service not running, own voices cannot be created or spoken, and everything else is unaffected.
//
// It serves only voices whose id starts with "own-": there is no way to hand it audio of somebody else.
#pragma once

#include <chrono>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>

#include "providers/http_client.hpp"
#include "providers/tts_engine.hpp"
#include "services/own_voice_service.hpp"

namespace podclass::providers::clone {

struct CloneConfig {
    std::string base_url;  // e.g. http://127.0.0.1:8200 ; empty = the add-on is not configured
    std::chrono::seconds timeout{600};  // a CPU can take minutes for a paragraph
};

class CloneTtsEngine final : public ITTSEngine {
public:
    CloneTtsEngine(CloneConfig config, std::shared_ptr<IHttpClient> http,
                   std::function<std::optional<services::OwnVoiceReference>(const std::string&)> reference);

    [[nodiscard]] std::string_view name() const noexcept override { return "clone (own voices)"; }
    // True for the languages the running add-on supports (so a lesson with an own voice is not turned into text only).
    [[nodiscard]] bool can_speak(std::string_view language) const noexcept override;
    [[nodiscard]] bool has_engine(std::string_view engine) const noexcept override { return engine == "clone"; }
    // The add-on answers one request at a time (one model on one GPU/CPU).
    [[nodiscard]] int parallelism() const noexcept override { return 1; }
    Result<audio::AudioClip> synthesize(const TtsRequest& request, std::stop_token token) override;

    // Is the add-on running? (a quick GET /health, remembered for 10 s)
    [[nodiscard]] bool ready();
    // Languages the add-on reports it can speak ("en", "hi", ...), or empty when it is not running.
    [[nodiscard]] bool can_clone(const std::string& language);

private:
    void refresh() const;
    CloneConfig config_;
    std::shared_ptr<IHttpClient> http_;
    std::function<std::optional<services::OwnVoiceReference>(const std::string&)> reference_;
    mutable std::mutex mutex_;
    mutable std::chrono::steady_clock::time_point checked_{};
    mutable bool ready_ = false;
    mutable std::vector<std::string> languages_;
};

}  // namespace podclass::providers::clone
