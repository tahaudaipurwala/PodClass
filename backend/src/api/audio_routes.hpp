// audio_routes.hpp - serves stored audio.
//
//   GET /api/v1/audio/{hash}.wav
//     200 whole file | 206 with "Range: bytes=a-b" | 416 bad range | 304 If-None-Match | 404
//
// The URL contains the SHA-256 of the bytes, so the content can never change:
// responses are cacheable "forever" (immutable) and the hash is the ETag.
#pragma once

#include <memory>

#include "api/router.hpp"
#include "storage/audio_store.hpp"

namespace podclass::api {

// Whole file, a byte range, or 304/416/404 for the audio with this content hash (shared by the token-protected route).
[[nodiscard]] ApiResponse serve_wav(const std::shared_ptr<storage::AudioStore>& store, const std::string& hash,
                                    const ApiRequest& request);

void register_audio_routes(Router& router, std::shared_ptr<storage::AudioStore> store);

}  // namespace podclass::api
