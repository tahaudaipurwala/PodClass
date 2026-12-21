// own_voice_service.hpp - "my own voice": a person records a sample of their voice, reads a consent sentence aloud,
// and the server (1) checks with speech-to-text that the consent sentence really was spoken, (2) keeps both
// recordings and the evidence, (3) adds a voice that only that person can use, (4) deletes everything on request.
//
// What this does NOT prove: that the voice in the sample belongs to the person who read the consent sentence (that
// needs a speaker-verification model). See docs/adr/0010-own-voice-consent.md.
#pragma once

#include <filesystem>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "domain/result.hpp"
#include "providers/stt_engine.hpp"
#include "storage/own_voice_repository.hpp"

namespace podclass::services {

struct OwnVoiceRequest {
    std::string name;
    std::string language;
    std::string reference_text;  // what they read for the sample (optional but improves the copy)
    std::string consent_text;    // must equal the sentence the server asked for
    std::string sample_wav;      // 16 kHz mono 16-bit WAV bytes, 8-60 s
    std::string consent_wav;     // same format, 2-30 s: the person reading the consent sentence
};

struct OwnVoiceReference {
    std::string wav;
    std::string text;
};

class OwnVoiceService {
public:
    static constexpr int kMaxPerPerson = 5;

    OwnVoiceService(std::shared_ptr<storage::IOwnVoiceRepository> repository, std::filesystem::path folder,
                    std::shared_ptr<providers::ISTTEngine> stt, std::function<bool(const std::string&)> can_clone_language,
                    std::function<std::int64_t()> now_unix);

    // The sentence a person must read aloud for this name.
    [[nodiscard]] static std::string consent_statement(const std::string& name);
    // 0..1: how much of the sentence the speech-to-text heard (word recall, order ignored).
    [[nodiscard]] static double consent_match(const std::string& required, const std::string& heard);

    // Registers every saved voice (call once at start-up).
    void restore();
    [[nodiscard]] Result<storage::OwnVoiceRecord> create(const std::string& user_id, const OwnVoiceRequest& request);
    [[nodiscard]] std::vector<storage::OwnVoiceRecord> list(const std::string& user_id);
    [[nodiscard]] Result<void> remove(const std::string& user_id, const std::string& id);  // the files, the record, the voice
    [[nodiscard]] Result<std::string> sample_wav(const std::string& user_id, const std::string& id);
    // The reference recording for the speech engine. Only the engine calls this.
    [[nodiscard]] std::optional<OwnVoiceReference> reference(const std::string& id);

private:
    [[nodiscard]] Result<storage::OwnVoiceRecord> owned(const std::string& user_id, const std::string& id);

    std::shared_ptr<storage::IOwnVoiceRepository> repository_;
    std::filesystem::path folder_;
    std::shared_ptr<providers::ISTTEngine> stt_;
    std::function<bool(const std::string&)> can_clone_;
    std::function<std::int64_t()> now_;
};

}  // namespace podclass::services
