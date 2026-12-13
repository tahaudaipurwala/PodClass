// session_repository.hpp - where long-form listening sessions (an outline of parts, each part a lesson) live.
#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "domain/longform.hpp"
#include "domain/result.hpp"

namespace podclass::storage {

// planning: the outline is being written. running: parts are being written and voiced. The rest are final.
enum class SessionStatus { Planning, Running, Completed, Failed, Cancelled };
[[nodiscard]] std::string_view to_string(SessionStatus status) noexcept;

enum class PartStatus { Pending, Generating, Ready, Failed };
[[nodiscard]] std::string_view to_string(PartStatus status) noexcept;

struct NewSession {
    std::string id;  // util::new_session_id()
    std::string language;
    std::string level;
    std::string voice;  // lesson voice persona; empty = the language's default
    std::string notes;  // the source material, kept so later parts can be written while earlier ones play
    int target_minutes = 20;
};

struct SessionPart {
    std::string title;
    std::string focus;
    int minutes = 0;
    std::string lesson_id;  // empty until the part's lesson is started
    PartStatus status{PartStatus::Pending};
};

struct SessionRecord {
    std::string id;
    SessionStatus status{SessionStatus::Planning};
    std::string title;
    std::string language;
    std::string level;
    std::string voice;
    int target_minutes = 20;
    int playing_part = 0;  // the part the listener is on (drives how far ahead parts are written)
    std::string error_code;
    std::string error_message;
    std::int64_t created_at = 0;
    std::int64_t updated_at = 0;
    std::vector<SessionPart> parts;
};

struct SessionSummary {
    std::string id;
    SessionStatus status{SessionStatus::Planning};
    std::string title;
    std::string language;
    int target_minutes = 20;
    int part_count = 0;
    int parts_ready = 0;
    std::int64_t created_at = 0;
};

class ISessionRepository {
public:
    virtual ~ISessionRepository() = default;

    // Conflict if the id exists. Starts as Planning.
    virtual Result<void> create_session(const NewSession& session) = 0;
    // The outline: Planning -> Running with every part Pending (Conflict otherwise).
    virtual Result<void> save_plan(const std::string& id, const LongFormPlan& plan) = 0;
    // Records progress of one part. NotFound (session) / InvalidArgument (index out of range).
    virtual Result<void> set_part(const std::string& id, int index, PartStatus status, const std::string& lesson_id) = 0;
    // Where the listener is. The index is clamped to the parts; NotFound if the session does not exist.
    virtual Result<void> set_playing_part(const std::string& id, int index) = 0;
    // Planning/Running -> Completed, Failed or Cancelled exactly once (Conflict otherwise).
    virtual Result<void> finish_session(const std::string& id, SessionStatus status, const std::optional<Error>& error) = 0;
    // Failed/Cancelled session that already has a plan -> Running again: parts that were not Ready become Pending.
    // Conflict if the session is not finished, or never got a plan (start a new one instead).
    virtual Result<void> reopen_session(const std::string& id) = 0;
    virtual Result<SessionRecord> get_session(const std::string& id) = 0;
    virtual Result<std::string> session_notes(const std::string& id) = 0;
    virtual Result<std::vector<SessionSummary>> list_sessions(int limit, int offset) = 0;  // newest first
    virtual Result<void> remove_session(const std::string& id) = 0;                       // the lessons are NOT removed here
    // The session a lesson belongs to, if any (lessons made for a session part).
    virtual Result<std::optional<std::string>> session_of_lesson(const std::string& lesson_id) = 0;
    virtual Result<int> fail_interrupted_sessions() = 0;

protected:
    ISessionRepository() = default;
    ISessionRepository(const ISessionRepository&) = default;
    ISessionRepository& operator=(const ISessionRepository&) = default;
};

}  // namespace podclass::storage
