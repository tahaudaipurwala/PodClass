// live_routes.hpp - the live character call (services/live_service.hpp).
//
//   GET  /api/v1/live/characters  -> {"characters": [{id, name, tagline}]}
//   POST /api/v1/live/turn        {character, language, native_language, mode, level, voice, history[], text}
//                                 -> {say, explain, correction, audio_url|null, duration_ms, voice, note, timings_ms}
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/live_service.hpp"

namespace podclass::api {

void register_live_routes(Router& router, std::shared_ptr<services::LiveService> service);

}  // namespace podclass::api
