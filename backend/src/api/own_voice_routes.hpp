// own_voice_routes.hpp - the "My voice" studio (see services/own_voice_service.hpp and docs/OWN_VOICE.md).
//
//   GET    /api/v1/own-voices                  the person's own voices, and whether the add-on is running
//   GET    /api/v1/own-voices/consent?name=..  the sentence they must read aloud
//   POST   /api/v1/own-voices                  {name, language, reference_text, consent_text, sample_wav, consent_wav}
//                                              (the two recordings as base64 16 kHz mono WAV)
//   GET    /api/v1/own-voices/{id}/sample      their own sample, to listen back
//   DELETE /api/v1/own-voices/{id}             delete the voice, both recordings and the consent record
#pragma once

#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "api/router.hpp"
#include "providers/clone/clone_tts_engine.hpp"
#include "services/own_voice_service.hpp"

namespace podclass::api {

// `clone` may be null (the add-on is not configured).
void register_own_voice_routes(Router& router, std::shared_ptr<services::OwnVoiceService> service,
                               std::shared_ptr<providers::clone::CloneTtsEngine> clone);

}  // namespace podclass::api
