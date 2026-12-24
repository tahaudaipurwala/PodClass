// live_service.hpp - "live call": talk with an animated character, turn by turn.
//
// One turn = the student's words in (typed, or heard by the speech-to-text route) -> the character's reply out, as
// text AND spoken audio. The page keeps the conversation and sends it back each turn; the server stores nothing.
//
// Honest limits: this is turn-taking (listen, think, speak), not a continuous two-way audio stream, so there is a
// pause of a few seconds each turn. The character is a cartoon: its mouth is moved by the loudness of the audio.
// Characters are original (no real person, no film or game character). The student's words are untrusted data.
#pragma once

#include <memory>
#include <span>
#include <stop_token>
#include <string>
#include <string_view>
#include <vector>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"
#include "providers/tts_engine.hpp"
#include "storage/audio_store.hpp"

namespace podclass::services {

struct Character {
    std::string_view id;       // "mira"
    std::string_view name;     // "Mira"
    std::string_view tagline;  // shown on the picker
    std::string_view persona;  // how it talks (instructions written by us)
    int voice_slot;            // which of the language's voices it prefers (taken modulo how many exist)
};

struct LiveTurn {
    std::string role;  // "student" | "character"
    std::string text;
};

struct LiveRequest {
    std::string character;
    std::string language = "en";        // what the character speaks
    std::string native_language = "en"; // what explanations are written in (language mode)
    std::string mode = "chat";          // "chat" | "language"
    std::string level = "beginner";     // language mode: beginner | intermediate | advanced
    std::string voice;                  // optional: a voice id chosen by the student ("" = the character's own)
    std::vector<LiveTurn> history;      // oldest first, at most kMaxHistory
    std::string text;                   // what the student just said ("" = start the call)
    bool speak = true;                  // false: answer in text now, and let the page ask for the voice separately (live/speak)
};

struct LiveReply {
    std::string say;         // what the character says (spoken)
    std::string explain;     // language mode: meaning/help in the student's language
    std::string correction;  // language mode: a gentler "you could say ..." when the student made a mistake
    std::string audio_hash;  // "" when it could not be spoken
    int duration_ms = 0;
    std::string voice;
    std::string note;        // why there is no audio, when there is none
    int llm_ms = 0;
    int tts_ms = 0;
};

class LiveService {
public:
    static constexpr std::size_t kMaxHistory = 12;
    static constexpr std::size_t kMaxText = 600;

    LiveService(std::shared_ptr<providers::ILLMProvider> llm, std::shared_ptr<providers::ITTSEngine> tts,
                std::shared_ptr<storage::AudioStore> audio);

    [[nodiscard]] static std::span<const Character> characters() noexcept;
    [[nodiscard]] static const Character* find_character(std::string_view id) noexcept;

    // Splits "SAY: ...\nEXPLAIN: ...\nFIX: ..." (the format the model is asked for). Text without labels is all `say`.
    [[nodiscard]] static LiveReply parse_reply(std::string_view model_text);

    [[nodiscard]] Result<LiveReply> turn(const LiveRequest& request, std::stop_token token);
    // Gives a finished text answer its voice. Slow or limited cloud voices therefore never hold up the words.
    [[nodiscard]] Result<LiveReply> speak(const LiveRequest& request, std::string_view say_text, std::stop_token token);

private:
    [[nodiscard]] Result<LiveReply> attach_voice(LiveReply reply, const LiveRequest& in, const Character& character, std::stop_token token);
    std::shared_ptr<providers::ILLMProvider> llm_;
    std::shared_ptr<providers::ITTSEngine> tts_;
    std::shared_ptr<storage::AudioStore> audio_;
};

}  // namespace podclass::services
