// own_voice_repository.hpp - the records of own voices (consented recordings). The audio files live in the data
// folder next to the database; this is who made each voice, what they agreed to and what the server heard them say.
#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "domain/result.hpp"

namespace podclass::storage {

struct OwnVoiceRecord {
    std::string id;              // "own-" + random hex; also the voice id in the Voice Library
    std::string user_id;         // "" when sign-in is off
    std::string name;            // what the person called it
    std::string language;        // the language it will speak
    std::int64_t created_at = 0;
    std::string consent_text;    // the exact sentence the person had to read aloud
    std::string heard_text;      // what speech-to-text heard them say (the evidence)
    std::string reference_text;  // what they read for the sample ("" = not known)
    std::int64_t sample_ms = 0;
};

class IOwnVoiceRepository {
public:
    virtual ~IOwnVoiceRepository() = default;
    virtual Result<void> put_own_voice(const OwnVoiceRecord& record) = 0;
    virtual Result<std::vector<OwnVoiceRecord>> list_own_voices() = 0;  // everybody's, for start-up
    virtual Result<std::optional<OwnVoiceRecord>> get_own_voice(const std::string& id) = 0;
    virtual Result<void> delete_own_voice(const std::string& id) = 0;
};

}  // namespace podclass::storage
