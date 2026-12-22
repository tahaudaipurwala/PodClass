// share_routes.hpp - read-only links to finished lessons.
//
//   POST   /api/v1/lessons/{id}/share        (owner)  -> {"token","shared":true}; the same token if already shared
//   GET    /api/v1/lessons/{id}/share        (owner)  -> {"shared":bool,"token"?}
//   DELETE /api/v1/lessons/{id}/share        (owner)  -> {"shared":false}; the old link stops working at once
//   GET    /api/v1/shared/{token}                     PUBLIC: title, language, level, parts (text and audio links)
//   GET    /api/v1/shared/{token}/audio/{n}           PUBLIC: the audio of part n of THAT lesson only
//
// The public routes show no ids, no voice settings and no errors; the audio is reached through the token so the
// normal audio route can stay behind sign-in.
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/share_store.hpp"
#include "storage/audio_store.hpp"
#include "storage/lesson_repository.hpp"

namespace podclass::api {

void register_share_routes(Router& router, std::shared_ptr<services::ShareStore> shares,
                           std::shared_ptr<storage::ILessonRepository> lessons,
                           std::shared_ptr<storage::AudioStore> audio);

}  // namespace podclass::api
