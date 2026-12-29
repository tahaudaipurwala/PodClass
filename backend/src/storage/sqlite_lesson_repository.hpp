// sqlite_lesson_repository.hpp - ILessonRepository on SQLite (via SQLiteCpp).
#pragma once

#include <cstdint>
#include <filesystem>
#include <functional>
#include <memory>

#include "storage/audio_usage.hpp"
#include "storage/lesson_repository.hpp"
#include "storage/listening_repository.hpp"
#include "storage/review_repository.hpp"
#include "storage/auth_repository.hpp"
#include "storage/ownership_repository.hpp"
#include "storage/own_voice_repository.hpp"
#include "storage/podcast_repository.hpp"
#include "storage/session_repository.hpp"
#include "storage/tutor_repository.hpp"

namespace podclass::storage {

struct SqliteOptions {
    // ":memory:" gives a private throw-away database (tests).
    std::filesystem::path path = ":memory:";
    // Seconds since the Unix epoch; injectable so tests need no sleeping.
    std::function<std::int64_t()> now;  // default: system clock
};

class SqliteLessonRepository final : public ILessonRepository, public ITutorRepository, public IPodcastRepository, public ISessionRepository, public IListeningRepository, public IReviewRepository, public IAuthRepository, public IOwnershipRepository, public IOwnVoiceRepository, public IAudioUsage {
public:
    // Opens (creating if needed) the database and applies pending migrations.
    // Fails if the file is not a database, or was written by a NEWER PodClass.
    [[nodiscard]] static Result<std::unique_ptr<SqliteLessonRepository>> open(
        SqliteOptions options);
    ~SqliteLessonRepository() override;

    Result<void> create(const NewLesson& lesson) override;
    Result<void> set_title(const std::string& id, const std::string& title) override;
    Result<void> add_segment(const std::string& id, const StoredSegment& segment) override;
    Result<void> finish(const std::string& id, LessonStatus status,
                        const std::optional<Error>& error) override;
    Result<LessonRecord> get(const std::string& id) override;
    Result<std::vector<LessonSummary>> list(int limit, int offset) override;
    Result<void> remove(const std::string& id) override;
    Result<int> fail_interrupted() override;

    // IOwnVoiceRepository
    Result<void> put_own_voice(const OwnVoiceRecord& record) override;
    Result<std::vector<OwnVoiceRecord>> list_own_voices() override;
    Result<std::optional<OwnVoiceRecord>> get_own_voice(const std::string& id) override;
    Result<void> delete_own_voice(const std::string& id) override;

    // IOwnershipRepository
    Result<void> claim(const std::string& kind, const std::string& id, const std::string& user_id) override;
    Result<std::optional<std::string>> owner(const std::string& kind, const std::string& id) override;

    // IAuthRepository
    Result<int> count_users() override;
    Result<void> create_user(const User& user) override;
    Result<std::optional<User>> find_user(const std::string& username) override;
    Result<std::optional<User>> find_user_by_id(const std::string& id) override;
    Result<std::optional<User>> find_user_by_login(const std::string& login) override;
    Result<std::optional<User>> find_user_by_email(const std::string& email) override;
    Result<void> put_reset(const std::string& token_hash, const std::string& user_id, std::int64_t expires_at) override;
    Result<std::optional<std::string>> take_reset(const std::string& token_hash, std::int64_t now) override;
    Result<void> put_session(const std::string& token_hash, const std::string& user_id, std::int64_t created_at,
                             std::int64_t expires_at) override;
    Result<std::optional<std::string>> session_user(const std::string& token_hash, std::int64_t now) override;
    Result<void> delete_session(const std::string& token_hash) override;
    Result<void> purge_expired(std::int64_t now) override;
    Result<void> update_password(const std::string& user_id, const std::string& salt_hex, const std::string& hash_hex,
                                 int iterations) override;
    Result<void> delete_sessions_of_user(const std::string& user_id, const std::string& keep_token_hash) override;
    Result<int> count_sessions(const std::string& user_id, std::int64_t now) override;

    // IReviewRepository
    Result<int> sync_lesson(const std::string& lesson_id, std::int64_t now) override;
    Result<std::vector<Concept>> due(std::int64_t now, int limit) override;
    Result<Concept> get_concept(const std::string& id) override;
    Result<void> save_review(const Concept& updated) override;
    Result<MasterySummary> summary(std::int64_t now) override;

    // ITutorRepository
    Result<std::optional<TutorSession>> load_session(const std::string& lesson_id) override;
    Result<void> save_session(const std::string& lesson_id, const TutorSession& session) override;
    Result<std::vector<std::string>> lessons_in_state(TutorState state) override;
    Result<void> add_turn(const std::string& lesson_id, const StoredTurn& turn) override;
    Result<void> finish_turn(const std::string& lesson_id, std::uint64_t job_id,
                             const TurnOutcome& outcome) override;
    Result<std::vector<StoredTurn>> turns(const std::string& lesson_id) override;
    Result<int> fail_pending_turns() override;

    // IPodcastRepository
    Result<void> create_podcast(const NewPodcast& podcast) override;
    Result<void> save_generated(const std::string& id, const PodcastScript& script) override;
    Result<void> replace_script(const std::string& id, const PodcastScript& script) override;
    Result<void> set_voices(const std::string& id, const HostVoices& voices) override;
    Result<void> finish_podcast(const std::string& id, PodcastStatus status, const std::optional<Error>& error) override;
    Result<void> begin_render(const std::string& id) override;
    Result<void> set_turn_audio(const std::string& id, int index, const TurnAudio& audio) override;
    Result<void> finish_render(const std::string& id, RenderStatus status, const std::string& episode_hash, int episode_ms,
                               const std::optional<Error>& error) override;
    Result<PodcastRecord> get_podcast(const std::string& id) override;
    Result<std::vector<PodcastSummary>> list_podcasts(int limit, int offset) override;
    Result<void> remove_podcast(const std::string& id) override;
    Result<int> fail_interrupted_podcasts() override;

    // ISessionRepository
    Result<void> create_session(const NewSession& session) override;
    Result<void> save_plan(const std::string& id, const LongFormPlan& plan) override;
    Result<void> set_part(const std::string& id, int index, PartStatus status, const std::string& lesson_id) override;
    Result<void> set_playing_part(const std::string& id, int index) override;
    Result<void> finish_session(const std::string& id, SessionStatus status, const std::optional<Error>& error) override;
    Result<void> reopen_session(const std::string& id) override;
    Result<SessionRecord> get_session(const std::string& id) override;
    Result<std::string> session_notes(const std::string& id) override;
    Result<std::vector<SessionSummary>> list_sessions(int limit, int offset) override;
    Result<void> remove_session(const std::string& id) override;
    Result<std::optional<std::string>> session_of_lesson(const std::string& lesson_id) override;
    Result<int> fail_interrupted_sessions() override;

    // IListeningRepository
    Result<std::optional<std::vector<int>>> item_shape(ItemKind kind, const std::string& id) override;
    Result<void> save_progress(ItemKind kind, const std::string& id, const ListenPosition& position, bool completed) override;
    Result<std::optional<Progress>> get_progress(ItemKind kind, const std::string& id) override;
    Result<std::string> add_bookmark(const NewBookmark& bookmark) override;
    Result<std::vector<Bookmark>> list_bookmarks(ItemKind kind, const std::string& id) override;
    Result<void> remove_bookmark(const std::string& id) override;
    Result<std::vector<LibraryItem>> list_library(const LibraryQuery& query) override;

    // IAudioUsage
    Result<bool> audio_in_use(const std::string& hash) override;

    // Schema version stored in the file (PRAGMA user_version).
    [[nodiscard]] int schema_version();
    // The version this build of PodClass writes.
    [[nodiscard]] static int latest_schema_version() noexcept;

private:
    struct Impl;
    explicit SqliteLessonRepository(std::unique_ptr<Impl> impl);
    std::unique_ptr<Impl> impl_;
};

}  // namespace podclass::storage
