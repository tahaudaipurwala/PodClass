#include "services/own_voice_service.hpp"

#include "services/lesson_prompt.hpp"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <map>
#include <sstream>

#include "audio/wav_reader.hpp"
#include "domain/languages.hpp"
#include "domain/voice.hpp"
#include "util/crypto.hpp"

namespace podclass::services {
namespace {

Error bad(std::string m) { return Error{ErrorCode::InvalidArgument, std::move(m)}; }

std::vector<std::string> words_of(const std::string& text) {
    std::vector<std::string> out;
    std::string cur;
    for (const char ch : text) {
        const auto c = static_cast<unsigned char>(ch);
        if (std::isalnum(c) != 0 || c >= 0x80) {
            cur.push_back(c < 0x80 ? static_cast<char>(std::tolower(c)) : ch);
        } else if (!cur.empty()) {
            out.push_back(std::move(cur));
            cur.clear();
        }
    }
    if (!cur.empty()) out.push_back(std::move(cur));
    return out;
}

std::string read_file(const std::filesystem::path& p) {
    std::ifstream in(p, std::ios::binary);
    std::ostringstream ss;
    ss << in.rdbuf();
    return ss.str();
}

double loudest(const audio::AudioClip& clip) {
    float peak = 0.0F;
    for (const float s : clip.samples) peak = std::max(peak, std::fabs(s));
    return static_cast<double>(peak);
}

std::string sample_text_for(const std::string& language) {
    if (const auto* base = VoiceLibrary::default_for(language)) return std::string(base->sample_text);
    return "Hello, this is my own voice reading your lesson.";
}

}  // namespace

OwnVoiceService::OwnVoiceService(std::shared_ptr<storage::IOwnVoiceRepository> repository, std::filesystem::path folder,
                                 std::shared_ptr<providers::ISTTEngine> stt, std::function<bool(const std::string&)> can_clone_language,
                                 std::function<std::int64_t()> now_unix)
    : repository_(std::move(repository)), folder_(std::move(folder)), stt_(std::move(stt)), can_clone_(std::move(can_clone_language)),
      now_(std::move(now_unix)) {}

std::string OwnVoiceService::consent_statement(const std::string& name) {
    return "I, " + name + ", agree that PodClass may make a synthetic copy of my own voice and use it to speak lessons and "
           "podcasts for me. I can delete it at any time.";
}

double OwnVoiceService::consent_match(const std::string& required, const std::string& heard) {
    const auto need = words_of(required);
    if (need.empty()) return 0.0;
    std::map<std::string, int> have;
    for (const auto& w : words_of(heard)) ++have[w];
    int found = 0;
    for (const auto& w : need) {
        auto it = have.find(w);
        if (it != have.end() && it->second > 0) {
            --it->second;
            ++found;
        }
    }
    return static_cast<double>(found) / static_cast<double>(need.size());
}

void OwnVoiceService::restore() {
    auto all = repository_->list_own_voices();
    if (!all) return;
    for (const auto& r : *all) {
        VoiceLibrary::add_own(r.id, r.name, r.language, "Your own voice (consent recorded)", sample_text_for(r.language));
    }
}

Result<storage::OwnVoiceRecord> OwnVoiceService::create(const std::string& user_id, const OwnVoiceRequest& in) {
    std::string name = in.name;
    while (!name.empty() && name.back() == ' ') name.pop_back();
    while (!name.empty() && name.front() == ' ') name.erase(name.begin());
    if (name.empty() || count_characters(name) > 40) return bad("Give the voice a name of 1 to 40 characters.");
    for (const char ch : name) {
        if (static_cast<unsigned char>(ch) < 0x20) return bad("The name has an invalid character.");
    }
    if (!Languages::known(in.language)) return bad("Unknown language.");
    if (!can_clone_ || !can_clone_(in.language)) {
        return bad("The voice add-on on this server cannot speak that language yet. Start it first (see docs/OWN_VOICE.md).");
    }
    if (in.reference_text.size() > 600) return bad("The text you read is too long (600 characters at most).");
    const auto required = consent_statement(name);
    if (in.consent_text != required) return bad("The consent sentence changed. Reload the page and read the new sentence.");

    auto sample = audio::decode_speech_wav(in.sample_wav);
    if (!sample) return bad("The voice sample: " + sample.error().message);
    if (sample->duration_seconds() < 8.0) return bad("The voice sample is too short: speak for at least 10 seconds.");
    if (loudest(*sample) < 0.02) return bad("The voice sample is silent. Check the microphone.");
    auto consent = audio::decode_speech_wav(in.consent_wav);
    if (!consent) return bad("The consent recording: " + consent.error().message);
    if (consent->duration_seconds() < 2.0) return bad("The consent recording is too short.");

    if (!stt_ || !stt_->can_hear("en")) {
        return bad("This server cannot check the spoken consent (speech-to-text is off), so it cannot create an own voice.");
    }
    providers::SttRequest call;
    call.audio = *consent;
    call.language = "en";
    auto heard = stt_->transcribe(call, std::stop_token{});
    if (!heard) return heard.error();
    const double match = consent_match(required, heard->text);
    if (match < 0.7) {
        return bad("I could not hear you read the consent sentence clearly (I heard: \"" + heard->text +
                   "\"). Read it again, slowly, in a quiet room.");
    }

    auto existing = repository_->list_own_voices();
    if (!existing) return existing.error();
    if (std::count_if(existing->begin(), existing->end(), [&](const auto& r) { return r.user_id == user_id; }) >= kMaxPerPerson) {
        return bad("You already have " + std::to_string(kMaxPerPerson) + " own voices. Delete one first.");
    }

    storage::OwnVoiceRecord record;
    record.id = "own-" + util::secure_random_hex(8);
    record.user_id = user_id;
    record.name = name;
    record.language = std::string(VoiceLibrary::speech_language(in.language));  // hinglish -> hi, ar-eg -> ar
    record.created_at = now_();
    record.consent_text = required;
    record.heard_text = heard->text;
    record.reference_text = in.reference_text;
    record.sample_ms = static_cast<std::int64_t>(sample->duration_seconds() * 1000.0);

    const auto dir = folder_ / record.id;
    std::error_code ec;
    std::filesystem::create_directories(dir, ec);
    std::ofstream(dir / "sample.wav", std::ios::binary | std::ios::trunc) << in.sample_wav;
    std::ofstream(dir / "consent.wav", std::ios::binary | std::ios::trunc) << in.consent_wav;
    if (!std::filesystem::exists(dir / "sample.wav") || !std::filesystem::exists(dir / "consent.wav")) {
        return Error{ErrorCode::Internal, "the recordings could not be saved in the data folder"};
    }
    if (auto saved = repository_->put_own_voice(record); !saved) {
        std::filesystem::remove_all(dir, ec);
        return saved.error();
    }
    VoiceLibrary::add_own(record.id, record.name, record.language, "Your own voice (consent recorded)", sample_text_for(record.language));
    return record;
}

std::vector<storage::OwnVoiceRecord> OwnVoiceService::list(const std::string& user_id) {
    std::vector<storage::OwnVoiceRecord> mine;
    if (auto all = repository_->list_own_voices()) {
        for (auto& r : *all) {
            if (r.user_id == user_id) mine.push_back(std::move(r));
        }
    }
    return mine;
}

Result<storage::OwnVoiceRecord> OwnVoiceService::owned(const std::string& user_id, const std::string& id) {
    auto found = repository_->get_own_voice(id);
    if (!found) return found.error();
    if (!found->has_value() || (*found)->user_id != user_id) return Error{ErrorCode::NotFound, "no such voice"};  // not "forbidden"
    return **found;
}

Result<void> OwnVoiceService::remove(const std::string& user_id, const std::string& id) {
    auto record = owned(user_id, id);
    if (!record) return record.error();
    VoiceLibrary::remove_own(id);
    if (auto deleted = repository_->delete_own_voice(id); !deleted) return deleted.error();
    std::error_code ec;
    std::filesystem::remove_all(folder_ / id, ec);
    return {};
}

Result<std::string> OwnVoiceService::sample_wav(const std::string& user_id, const std::string& id) {
    auto record = owned(user_id, id);
    if (!record) return record.error();
    auto bytes = read_file(folder_ / id / "sample.wav");
    if (bytes.empty()) return Error{ErrorCode::NotFound, "the recording is gone"};
    return bytes;
}

std::optional<OwnVoiceReference> OwnVoiceService::reference(const std::string& id) {
    if (!VoiceLibrary::is_own(id) || id.find_first_of("/\\.") != std::string::npos) return std::nullopt;
    auto record = repository_->get_own_voice(id);
    if (!record || !record->has_value()) return std::nullopt;
    auto wav = read_file(folder_ / id / "sample.wav");
    if (wav.empty()) return std::nullopt;
    return OwnVoiceReference{std::move(wav), (*record)->reference_text};
}

}  // namespace podclass::services
