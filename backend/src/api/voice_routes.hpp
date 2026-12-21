// voice_routes.hpp - GET /api/v1/voices: the voice library, for the settings screen.
//
// -> {"voices":[{"id","name","language","description","default_speed","engine","available"}],
//     "default_voice":{"en":"en-maya","hi":"hi-asha"}}
// `available` is false when the installed speech model cannot speak that voice's language, so the
// app can grey it out instead of failing later. Speaker numbers and licence keys are not exposed.
#pragma once

#include <functional>
#include <memory>
#include <string>

#include "api/router.hpp"
#include "providers/clone/clone_tts_engine.hpp"
#include "services/own_voice_service.hpp"
#include "services/voice_preview.hpp"

namespace podclass::api {

// GET /api/v1/voices/{id}/preview -> {"voice","audio_url","duration_ms"}: the voice says one fixed
// sentence (404 unknown voice, 502 if this server cannot speak that language). Cached.
//
// `speaks(language)` tells whether the running server can really speak "en" / "hi" (engine loaded).
// `previews` may be null (no speech model): the preview route then answers 502.
//
// `has_engine(engine)` (optional) tells whether one voice's own model (a voice pack) is installed, so the
// list can grey out single voices. Null = every voice of a speakable language counts as available.
//
// GET /api/v1/languages -> every language PodClass can write a lesson in, with whether a voice can read
// it aloud on this server ("speech": true/false) and which voices exist for it.
void register_voice_routes(Router& router, std::function<bool(const std::string&)> speaks,
                           std::shared_ptr<services::VoicePreviewService> previews = nullptr,
                           std::function<bool(const std::string&)> has_engine = nullptr,
                           std::shared_ptr<services::OwnVoiceService> own_voices = nullptr,
                           std::shared_ptr<providers::clone::CloneTtsEngine> clone = nullptr);

}  // namespace podclass::api
