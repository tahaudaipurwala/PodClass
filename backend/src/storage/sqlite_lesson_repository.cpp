#include "storage/sqlite_lesson_repository.hpp"

#include <SQLiteCpp/SQLiteCpp.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <mutex>

#include "util/ids.hpp"

namespace podclass::storage {
namespace {

// Migrations: index i upgrades the database from version i to version i+1.
// NEVER edit a migration that has shipped; append a new one.
constexpr std::array<const char*, 13> kMigrations = {
    // v1: lessons and their segments
    R"SQL(
    CREATE TABLE lessons (
        id            TEXT PRIMARY KEY,
        status        TEXT NOT NULL CHECK (status IN ('generating','completed','failed','cancelled')),
        title         TEXT NOT NULL DEFAULT '',
        language      TEXT NOT NULL,
        level         TEXT NOT NULL,
        error_code    TEXT NOT NULL DEFAULT '',
        error_message TEXT NOT NULL DEFAULT '',
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
    );
    CREATE INDEX idx_lessons_created ON lessons (created_at DESC);
    CREATE TABLE segments (
        lesson_id    TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
        idx          INTEGER NOT NULL CHECK (idx >= 0),
        kind         TEXT NOT NULL,
        display_text TEXT NOT NULL,
        spoken_text  TEXT NOT NULL,
        audio_hash   TEXT NOT NULL DEFAULT '',
        duration_ms  INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (lesson_id, idx)
    );
    )SQL",
    // v2: tutor sessions (one row per lesson) and question/answer turns
    R"SQL(
    CREATE TABLE tutor_sessions (
        lesson_id           TEXT PRIMARY KEY REFERENCES lessons (id) ON DELETE CASCADE,
        state               TEXT NOT NULL,
        segments_ready      INTEGER NOT NULL,
        generation_finished INTEGER NOT NULL,
        generation_failed   INTEGER NOT NULL,
        current_segment     INTEGER NOT NULL,
        resume_segment      INTEGER,
        resume_offset_ms    INTEGER,
        after_lesson        INTEGER NOT NULL,
        answer_jobs_started INTEGER NOT NULL,
        active_answer_job   INTEGER NOT NULL,
        updated_at          INTEGER NOT NULL
    );
    CREATE INDEX idx_tutor_sessions_state ON tutor_sessions (state);
    CREATE TABLE tutor_turns (
        lesson_id       TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
        job_id          INTEGER NOT NULL,
        question        TEXT NOT NULL,
        style           TEXT NOT NULL,
        about_segment   INTEGER NOT NULL,
        about_offset_ms INTEGER NOT NULL,
        status          TEXT NOT NULL CHECK (status IN ('pending','ready','failed','cancelled')),
        answer_display  TEXT NOT NULL DEFAULT '',
        answer_spoken   TEXT NOT NULL DEFAULT '',
        audio_hash      TEXT NOT NULL DEFAULT '',
        duration_ms     INTEGER NOT NULL DEFAULT 0,
        error_message   TEXT NOT NULL DEFAULT '',
        created_at      INTEGER NOT NULL,
        PRIMARY KEY (lesson_id, job_id)
    );
    )SQL",
    // v3: the voice persona chosen for the lesson (empty = the language's default, kept for old rows)
    R"SQL(
    ALTER TABLE lessons ADD COLUMN voice TEXT NOT NULL DEFAULT '';
    )SQL",
    // v4: podcast episodes, their hosts' voices and the script (one row per turn)
    R"SQL(
    CREATE TABLE podcasts (
        id             TEXT PRIMARY KEY,
        status         TEXT NOT NULL CHECK (status IN ('generating','ready','failed','cancelled')),
        title          TEXT NOT NULL DEFAULT '',
        language       TEXT NOT NULL,
        host_count     INTEGER NOT NULL CHECK (host_count IN (2,3)),
        target_minutes INTEGER NOT NULL,
        presenter_voice TEXT NOT NULL,
        expert_voice    TEXT NOT NULL,
        student_voice   TEXT NOT NULL DEFAULT '',
        error_code     TEXT NOT NULL DEFAULT '',
        error_message  TEXT NOT NULL DEFAULT '',
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL
    );
    CREATE INDEX idx_podcasts_created ON podcasts (created_at DESC);
    CREATE TABLE podcast_turns (
        podcast_id TEXT NOT NULL REFERENCES podcasts (id) ON DELETE CASCADE,
        idx        INTEGER NOT NULL CHECK (idx >= 0),
        speaker    TEXT NOT NULL CHECK (speaker IN ('presenter','expert','student')),
        text       TEXT NOT NULL,
        PRIMARY KEY (podcast_id, idx)
    );
    )SQL",
    // v5: voiced turns and the finished episode
    R"SQL(
    ALTER TABLE podcast_turns ADD COLUMN audio_hash TEXT NOT NULL DEFAULT '';
    ALTER TABLE podcast_turns ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE podcasts ADD COLUMN render_status TEXT NOT NULL DEFAULT 'none';
    ALTER TABLE podcasts ADD COLUMN episode_hash TEXT NOT NULL DEFAULT '';
    ALTER TABLE podcasts ADD COLUMN episode_ms INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE podcasts ADD COLUMN render_error_code TEXT NOT NULL DEFAULT '';
    ALTER TABLE podcasts ADD COLUMN render_error_message TEXT NOT NULL DEFAULT '';
    )SQL",
    // v6: long-form sessions (an outline of parts; each part is a lesson)
    R"SQL(
    CREATE TABLE sessions (
        id             TEXT PRIMARY KEY,
        status         TEXT NOT NULL CHECK (status IN ('planning','running','completed','failed','cancelled')),
        title          TEXT NOT NULL DEFAULT '',
        language       TEXT NOT NULL,
        level          TEXT NOT NULL,
        voice          TEXT NOT NULL DEFAULT '',
        notes          TEXT NOT NULL,
        target_minutes INTEGER NOT NULL,
        playing_part   INTEGER NOT NULL DEFAULT 0,
        error_code     TEXT NOT NULL DEFAULT '',
        error_message  TEXT NOT NULL DEFAULT '',
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL
    );
    CREATE TABLE session_parts (
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        idx        INTEGER NOT NULL,
        title      TEXT NOT NULL,
        focus      TEXT NOT NULL,
        minutes    INTEGER NOT NULL,
        lesson_id  TEXT NOT NULL DEFAULT '',
        status     TEXT NOT NULL CHECK (status IN ('pending','generating','ready','failed')),
        PRIMARY KEY (session_id, idx)
    );
    CREATE INDEX session_parts_lesson ON session_parts(lesson_id);
    )SQL",
    // v7: where the listener left off and bookmarks; both disappear with their item (triggers, since an item is
    // one of three tables)
    R"SQL(
    CREATE TABLE listening_progress (
        kind       TEXT NOT NULL CHECK (kind IN ('lesson','podcast','session')),
        item_id    TEXT NOT NULL,
        part       INTEGER NOT NULL DEFAULT 0,
        segment    INTEGER NOT NULL DEFAULT 0,
        offset_ms  INTEGER NOT NULL DEFAULT 0,
        completed  INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (kind, item_id)
    );
    CREATE TABLE bookmarks (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('lesson','podcast','session')),
        item_id    TEXT NOT NULL,
        part       INTEGER NOT NULL DEFAULT 0,
        segment    INTEGER NOT NULL DEFAULT 0,
        offset_ms  INTEGER NOT NULL DEFAULT 0,
        note       TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );
    CREATE INDEX bookmarks_item ON bookmarks(kind, item_id, created_at);
    CREATE TRIGGER lessons_listening_cleanup AFTER DELETE ON lessons BEGIN
        DELETE FROM listening_progress WHERE kind = 'lesson' AND item_id = old.id;
        DELETE FROM bookmarks WHERE kind = 'lesson' AND item_id = old.id;
    END;
    CREATE TRIGGER podcasts_listening_cleanup AFTER DELETE ON podcasts BEGIN
        DELETE FROM listening_progress WHERE kind = 'podcast' AND item_id = old.id;
        DELETE FROM bookmarks WHERE kind = 'podcast' AND item_id = old.id;
    END;
    CREATE TRIGGER sessions_listening_cleanup AFTER DELETE ON sessions BEGIN
        DELETE FROM listening_progress WHERE kind = 'session' AND item_id = old.id;
        DELETE FROM bookmarks WHERE kind = 'session' AND item_id = old.id;
    END;
    )SQL",
    // v8: review cards (spaced repetition) made from a lesson's segments; they go with their lesson
    R"SQL(
    CREATE TABLE concepts (
        id               TEXT PRIMARY KEY,
        lesson_id        TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
        segment_index    INTEGER NOT NULL,
        front            TEXT NOT NULL,
        back             TEXT NOT NULL,
        ease             REAL NOT NULL DEFAULT 2.5,
        interval_days    INTEGER NOT NULL DEFAULT 0,
        reps             INTEGER NOT NULL DEFAULT 0,
        lapses           INTEGER NOT NULL DEFAULT 0,
        p_known          REAL NOT NULL DEFAULT 0.3,
        due_at           INTEGER NOT NULL,
        last_reviewed_at INTEGER NOT NULL DEFAULT 0,
        created_at       INTEGER NOT NULL,
        UNIQUE (lesson_id, segment_index)
    );
    CREATE INDEX concepts_due ON concepts (due_at);
    )SQL",
    // v9: how much of each segment is supported by the student's notes (-1 = not checked)
    R"SQL(
    ALTER TABLE segments ADD COLUMN grounding REAL NOT NULL DEFAULT -1;
    )SQL",
    // v10: accounts and sign-in sessions (only a hash of each session token is stored)
    R"SQL(
    CREATE TABLE users (
        id         TEXT PRIMARY KEY,
        username   TEXT NOT NULL UNIQUE COLLATE NOCASE,
        salt_hex   TEXT NOT NULL,
        hash_hex   TEXT NOT NULL,
        iterations INTEGER NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE auth_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );
    CREATE INDEX auth_sessions_expiry ON auth_sessions (expires_at);
    )SQL",
    // 11: who owns what (lessons, podcasts, sessions, agent conversations, images), so people see only their own.
    R"SQL(
    CREATE TABLE ownership (
        kind    TEXT NOT NULL,
        id      TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        PRIMARY KEY (kind, id)
    );
    CREATE INDEX ownership_user ON ownership (user_id);
    )SQL",
    // 12: own voices (consented recordings). Deleting a row is the person's "delete my voice".
    R"SQL(
    CREATE TABLE own_voices (
        id             TEXT PRIMARY KEY,
        user_id        TEXT NOT NULL,
        name           TEXT NOT NULL,
        language       TEXT NOT NULL,
        created_at     INTEGER NOT NULL,
        consent_text   TEXT NOT NULL,
        heard_text     TEXT NOT NULL,
        reference_text TEXT NOT NULL,
        sample_ms      INTEGER NOT NULL
    );
    )SQL",
    // 13: an email address per account (sign in with it; "forgot password" mails a link) and one-time reset tokens
    // (only a hash of each token is stored; a token works once and expires).
    R"SQL(
    ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';
    CREATE UNIQUE INDEX users_email ON users (email COLLATE NOCASE) WHERE email <> '';
    CREATE TABLE password_resets (
        token_hash TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    );
    )SQL",
};

Error db_error(const std::exception& e) {
    // The message names the SQLite problem ("database is locked"); it never
    // contains user text because every value is bound as a parameter.
    return Error{ErrorCode::Internal, std::string("database error: ") + e.what()};
}

}  // namespace

std::string_view to_string(LessonStatus status) noexcept {
    switch (status) {
        case LessonStatus::Generating:
            return "generating";
        case LessonStatus::Completed:
            return "completed";
        case LessonStatus::Failed:
            return "failed";
        case LessonStatus::Cancelled:
            return "cancelled";
    }
    return "generating";
}

std::optional<LessonStatus> lesson_status_from_string(std::string_view text) noexcept {
    for (const auto s : {LessonStatus::Generating, LessonStatus::Completed, LessonStatus::Failed,
                         LessonStatus::Cancelled}) {
        if (to_string(s) == text) {
            return s;
        }
    }
    return std::nullopt;
}

struct SqliteLessonRepository::Impl {
    std::unique_ptr<SQLite::Database> db;
    std::function<std::int64_t()> now;
    std::mutex mutex;  // one connection, one user at a time

    bool lesson_exists(const std::string& id) {
        SQLite::Statement q(*db, "SELECT 1 FROM lessons WHERE id = ?");
        q.bind(1, id);
        return q.executeStep();
    }
};

SqliteLessonRepository::SqliteLessonRepository(std::unique_ptr<Impl> impl)
    : impl_(std::move(impl)) {}
SqliteLessonRepository::~SqliteLessonRepository() = default;

int SqliteLessonRepository::latest_schema_version() noexcept {
    return static_cast<int>(kMigrations.size());
}

Result<std::unique_ptr<SqliteLessonRepository>> SqliteLessonRepository::open(
    SqliteOptions options) {
    try {
        auto impl = std::make_unique<Impl>();
        impl->now = options.now ? std::move(options.now) : [] {
            return static_cast<std::int64_t>(
                std::chrono::duration_cast<std::chrono::seconds>(
                    std::chrono::system_clock::now().time_since_epoch())
                    .count());
        };
        impl->db = std::make_unique<SQLite::Database>(
            options.path.string(), SQLite::OPEN_READWRITE | SQLite::OPEN_CREATE, 5000 /*busy ms*/);
        impl->db->exec("PRAGMA foreign_keys = ON");
        if (options.path != ":memory:") {
            impl->db->exec("PRAGMA journal_mode = WAL");  // readers do not block the writer
            impl->db->exec("PRAGMA synchronous = NORMAL");
        }

        const int current = impl->db->execAndGet("PRAGMA user_version").getInt();
        if (current > latest_schema_version()) {
            return Error{ErrorCode::InvalidArgument,
                         "this database was created by a newer PodClass (schema " +
                             std::to_string(current) + "); update PodClass or use another file"};
        }
        for (int v = current; v < latest_schema_version(); ++v) {
            SQLite::Transaction transaction(*impl->db);  // all-or-nothing per migration
            impl->db->exec(kMigrations[static_cast<std::size_t>(v)]);
            impl->db->exec("PRAGMA user_version = " + std::to_string(v + 1));
            transaction.commit();
        }
        return std::unique_ptr<SqliteLessonRepository>(new SqliteLessonRepository(std::move(impl)));
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

int SqliteLessonRepository::schema_version() {
    const std::lock_guard lock(impl_->mutex);
    return impl_->db->execAndGet("PRAGMA user_version").getInt();
}

Result<void> SqliteLessonRepository::create(const NewLesson& lesson) {
    if (lesson.id.empty()) {
        return Error{ErrorCode::InvalidArgument, "lesson id is empty"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        if (impl_->lesson_exists(lesson.id)) {
            return Error{ErrorCode::Conflict, "a lesson with this id already exists"};
        }
        const auto now = impl_->now();
        SQLite::Statement q(
            *impl_->db,
            "INSERT INTO lessons (id, status, language, level, voice, created_at, updated_at) "
            "VALUES (?, 'generating', ?, ?, ?, ?, ?)");
        q.bind(1, lesson.id);
        q.bind(2, lesson.language);
        q.bind(3, lesson.level);
        q.bind(4, lesson.voice);
        q.bind(5, static_cast<std::int64_t>(now));
        q.bind(6, static_cast<std::int64_t>(now));
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::set_title(const std::string& id, const std::string& title) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE lessons SET title = ?, updated_at = ? WHERE id = ?");
        q.bind(1, title);
        q.bind(2, static_cast<std::int64_t>(impl_->now()));
        q.bind(3, id);
        if (q.exec() == 0) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::add_segment(const std::string& id, const StoredSegment& s) {
    if (s.index < 0) {
        return Error{ErrorCode::InvalidArgument, "segment index must be >= 0"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!impl_->lesson_exists(id)) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        SQLite::Statement dup(*impl_->db, "SELECT 1 FROM segments WHERE lesson_id = ? AND idx = ?");
        dup.bind(1, id);
        dup.bind(2, s.index);
        if (dup.executeStep()) {
            return Error{ErrorCode::Conflict, "this segment is already stored"};
        }
        SQLite::Transaction transaction(*impl_->db);
        SQLite::Statement q(
            *impl_->db,
            "INSERT INTO segments (lesson_id, idx, kind, display_text, spoken_text, "
            "audio_hash, duration_ms, grounding) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, id);
        q.bind(2, s.index);
        q.bind(3, std::string(to_string(s.kind)));
        q.bind(4, s.display_text);
        q.bind(5, s.spoken_text);
        q.bind(6, s.audio_hash);
        q.bind(7, s.duration_ms);
        q.bind(8, s.grounding);
        q.exec();
        SQLite::Statement touch(*impl_->db, "UPDATE lessons SET updated_at = ? WHERE id = ?");
        touch.bind(1, static_cast<std::int64_t>(impl_->now()));
        touch.bind(2, id);
        touch.exec();
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::finish(const std::string& id, LessonStatus status,
                                            const std::optional<Error>& error) {
    if (status == LessonStatus::Generating) {
        return Error{ErrorCode::InvalidArgument, "finish() needs a final status"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!impl_->lesson_exists(id)) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        SQLite::Statement q(*impl_->db,
                            "UPDATE lessons SET status = ?, error_code = ?, error_message = ?, "
                            "updated_at = ? WHERE id = ? AND status = 'generating'");
        q.bind(1, std::string(to_string(status)));
        q.bind(2, error ? std::string(podclass::to_string(error->code)) : std::string());
        q.bind(3, error ? error->message : std::string());
        q.bind(4, static_cast<std::int64_t>(impl_->now()));
        q.bind(5, id);
        if (q.exec() == 0) {
            return Error{ErrorCode::Conflict, "the lesson has already finished"};
        }
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<LessonRecord> SqliteLessonRepository::get(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT status, title, language, level, error_code, error_message, "
                            "created_at, updated_at, voice FROM lessons WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        LessonRecord r;
        r.id = id;
        r.status =
            lesson_status_from_string(q.getColumn(0).getString()).value_or(LessonStatus::Failed);
        r.title = q.getColumn(1).getString();
        r.language = q.getColumn(2).getString();
        r.level = q.getColumn(3).getString();
        r.error_code = q.getColumn(4).getString();
        r.error_message = q.getColumn(5).getString();
        r.voice = q.getColumn(8).getString();
        r.created_at = q.getColumn(6).getInt64();
        r.updated_at = q.getColumn(7).getInt64();

        SQLite::Statement segs(
            *impl_->db,
            "SELECT idx, kind, display_text, spoken_text, audio_hash, duration_ms, grounding "
            "FROM segments WHERE lesson_id = ? ORDER BY idx");
        segs.bind(1, id);
        while (segs.executeStep()) {
            StoredSegment s;
            s.index = segs.getColumn(0).getInt();
            s.kind = segment_kind_from_string(segs.getColumn(1).getString())
                         .value_or(SegmentKind::Introduction);
            s.display_text = segs.getColumn(2).getString();
            s.spoken_text = segs.getColumn(3).getString();
            s.audio_hash = segs.getColumn(4).getString();
            s.duration_ms = segs.getColumn(5).getInt();
            s.grounding = segs.getColumn(6).getDouble();
            r.segments.push_back(std::move(s));
        }
        return r;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<LessonSummary>> SqliteLessonRepository::list(int limit, int offset) {
    if (limit < 1 || limit > 200 || offset < 0) {
        return Error{ErrorCode::InvalidArgument, "limit must be 1..200 and offset >= 0"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(
            *impl_->db,
            "SELECT l.id, l.status, l.title, l.language, l.level, l.created_at, "
            "(SELECT COUNT(*) FROM segments s WHERE s.lesson_id = l.id) "
            "FROM lessons l ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?");
        q.bind(1, limit);
        q.bind(2, offset);
        std::vector<LessonSummary> out;
        while (q.executeStep()) {
            LessonSummary s;
            s.id = q.getColumn(0).getString();
            s.status = lesson_status_from_string(q.getColumn(1).getString())
                           .value_or(LessonStatus::Failed);
            s.title = q.getColumn(2).getString();
            s.language = q.getColumn(3).getString();
            s.level = q.getColumn(4).getString();
            s.created_at = q.getColumn(5).getInt64();
            s.segment_count = q.getColumn(6).getInt();
            out.push_back(std::move(s));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::remove(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM lessons WHERE id = ?");  // segments cascade
        q.bind(1, id);
        if (q.exec() == 0) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<int> SqliteLessonRepository::fail_interrupted() {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE lessons SET status = 'failed', error_code = 'cancelled', "
                            "error_message = 'the server stopped before this lesson finished', "
                            "updated_at = ? WHERE status = 'generating'");
        q.bind(1, static_cast<std::int64_t>(impl_->now()));
        return q.exec();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

}  // namespace podclass::storage

// ===== ITutorRepository ======================================================

namespace podclass::storage {

std::string_view to_string(TurnStatus status) noexcept {
    switch (status) {
        case TurnStatus::Pending:
            return "pending";
        case TurnStatus::Ready:
            return "ready";
        case TurnStatus::Failed:
            return "failed";
        case TurnStatus::Cancelled:
            return "cancelled";
    }
    return "pending";
}

namespace {

TurnStatus turn_status_from_string(std::string_view text) {
    for (const auto s : {TurnStatus::Pending, TurnStatus::Ready, TurnStatus::Failed, TurnStatus::Cancelled}) {
        if (to_string(s) == text) {
            return s;
        }
    }
    return TurnStatus::Failed;
}

}  // namespace

Result<std::optional<TutorSession>> SqliteLessonRepository::load_session(const std::string& lesson_id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT state, segments_ready, generation_finished, generation_failed, "
                            "current_segment, resume_segment, resume_offset_ms, after_lesson, "
                            "answer_jobs_started, active_answer_job FROM tutor_sessions WHERE lesson_id = ?");
        q.bind(1, lesson_id);
        if (!q.executeStep()) {
            return std::optional<TutorSession>{};
        }
        const auto state = tutor_state_from_string(q.getColumn(0).getString());
        if (!state) {
            return Error{ErrorCode::Internal, "stored tutor session has an unknown state"};
        }
        TutorSession s;
        s.state = *state;
        s.segments_ready = q.getColumn(1).getInt();
        s.generation_finished = q.getColumn(2).getInt() != 0;
        s.generation_failed = q.getColumn(3).getInt() != 0;
        s.current_segment = q.getColumn(4).getInt();
        if (!q.getColumn(5).isNull()) {
            s.resume_point = Position{q.getColumn(5).getInt(), q.getColumn(6).getInt()};
        }
        s.after_lesson = q.getColumn(7).getInt() != 0;
        s.answer_jobs_started = static_cast<std::uint64_t>(q.getColumn(8).getInt64());
        s.active_answer_job = static_cast<std::uint64_t>(q.getColumn(9).getInt64());
        if (!is_consistent(s)) {
            return Error{ErrorCode::Internal, "stored tutor session is inconsistent"};
        }
        return std::optional<TutorSession>{s};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::save_session(const std::string& lesson_id, const TutorSession& s) {
    if (!is_consistent(s)) {
        return Error{ErrorCode::InvalidArgument, "refusing to store an inconsistent tutor session"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!impl_->lesson_exists(lesson_id)) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        SQLite::Statement q(*impl_->db,
                            "INSERT OR REPLACE INTO tutor_sessions (lesson_id, state, segments_ready, "
                            "generation_finished, generation_failed, current_segment, resume_segment, "
                            "resume_offset_ms, after_lesson, answer_jobs_started, active_answer_job, updated_at) "
                            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
        q.bind(1, lesson_id);
        q.bind(2, std::string(to_string(s.state)));
        q.bind(3, s.segments_ready);
        q.bind(4, s.generation_finished ? 1 : 0);
        q.bind(5, s.generation_failed ? 1 : 0);
        q.bind(6, s.current_segment);
        if (s.resume_point) {
            q.bind(7, s.resume_point->segment_index);
            q.bind(8, s.resume_point->offset_ms);
        } else {
            q.bind(7);  // NULL
            q.bind(8);
        }
        q.bind(9, s.after_lesson ? 1 : 0);
        q.bind(10, static_cast<std::int64_t>(s.answer_jobs_started));
        q.bind(11, static_cast<std::int64_t>(s.active_answer_job));
        q.bind(12, static_cast<std::int64_t>(impl_->now()));
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<std::string>> SqliteLessonRepository::lessons_in_state(TutorState state) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT lesson_id FROM tutor_sessions WHERE state = ? ORDER BY lesson_id");
        q.bind(1, std::string(to_string(state)));
        std::vector<std::string> ids;
        while (q.executeStep()) {
            ids.push_back(q.getColumn(0).getString());
        }
        return ids;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::add_turn(const std::string& lesson_id, const StoredTurn& t) {
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!impl_->lesson_exists(lesson_id)) {
            return Error{ErrorCode::NotFound, "no such lesson"};
        }
        SQLite::Statement exists(*impl_->db, "SELECT 1 FROM tutor_turns WHERE lesson_id = ? AND job_id = ?");
        exists.bind(1, lesson_id);
        exists.bind(2, static_cast<std::int64_t>(t.job_id));
        if (exists.executeStep()) {
            return Error{ErrorCode::Conflict, "that answer job already has a turn"};
        }
        SQLite::Statement q(*impl_->db,
                            "INSERT INTO tutor_turns (lesson_id, job_id, question, style, about_segment, "
                            "about_offset_ms, status, created_at) VALUES (?,?,?,?,?,?,?,?)");
        q.bind(1, lesson_id);
        q.bind(2, static_cast<std::int64_t>(t.job_id));
        q.bind(3, t.question);
        q.bind(4, t.style);
        q.bind(5, t.about_segment);
        q.bind(6, t.about_offset_ms);
        q.bind(7, std::string(to_string(TurnStatus::Pending)));
        q.bind(8, static_cast<std::int64_t>(impl_->now()));
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::finish_turn(const std::string& lesson_id, std::uint64_t job_id,
                                                 const TurnOutcome& o) {
    if (o.status == TurnStatus::Pending) {
        return Error{ErrorCode::InvalidArgument, "a turn cannot be finished as pending"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE tutor_turns SET status = ?, answer_display = ?, answer_spoken = ?, "
                            "audio_hash = ?, duration_ms = ?, error_message = ? "
                            "WHERE lesson_id = ? AND job_id = ? AND status = 'pending'");
        q.bind(1, std::string(to_string(o.status)));
        q.bind(2, o.answer_display);
        q.bind(3, o.answer_spoken);
        q.bind(4, o.audio_hash);
        q.bind(5, o.duration_ms);
        q.bind(6, o.error_message);
        q.bind(7, lesson_id);
        q.bind(8, static_cast<std::int64_t>(job_id));
        if (q.exec() == 1) {
            return ok();
        }
        SQLite::Statement exists(*impl_->db, "SELECT 1 FROM tutor_turns WHERE lesson_id = ? AND job_id = ?");
        exists.bind(1, lesson_id);
        exists.bind(2, static_cast<std::int64_t>(job_id));
        if (exists.executeStep()) {
            return Error{ErrorCode::Conflict, "the turn has already finished"};
        }
        return Error{ErrorCode::NotFound, "no such turn"};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<StoredTurn>> SqliteLessonRepository::turns(const std::string& lesson_id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT job_id, question, style, about_segment, about_offset_ms, status, "
                            "answer_display, answer_spoken, audio_hash, duration_ms, error_message, created_at "
                            "FROM tutor_turns WHERE lesson_id = ? ORDER BY job_id");
        q.bind(1, lesson_id);
        std::vector<StoredTurn> out;
        while (q.executeStep()) {
            StoredTurn t;
            t.job_id = static_cast<std::uint64_t>(q.getColumn(0).getInt64());
            t.question = q.getColumn(1).getString();
            t.style = q.getColumn(2).getString();
            t.about_segment = q.getColumn(3).getInt();
            t.about_offset_ms = q.getColumn(4).getInt();
            t.status = turn_status_from_string(q.getColumn(5).getString());
            t.answer_display = q.getColumn(6).getString();
            t.answer_spoken = q.getColumn(7).getString();
            t.audio_hash = q.getColumn(8).getString();
            t.duration_ms = q.getColumn(9).getInt();
            t.error_message = q.getColumn(10).getString();
            t.created_at = q.getColumn(11).getInt64();
            out.push_back(std::move(t));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<int> SqliteLessonRepository::fail_pending_turns() {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE tutor_turns SET status = 'failed', error_message = 'interrupted' "
                            "WHERE status = 'pending'");
        return q.exec();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

// ---------------------------------------------------------------- podcasts

std::string_view to_string(PodcastStatus status) noexcept {
    switch (status) {
        case PodcastStatus::Generating: return "generating";
        case PodcastStatus::Ready: return "ready";
        case PodcastStatus::Failed: return "failed";
        case PodcastStatus::Cancelled: return "cancelled";
    }
    return "generating";
}

std::string_view to_string(RenderStatus status) noexcept {
    switch (status) {
        case RenderStatus::None: return "none";
        case RenderStatus::Rendering: return "rendering";
        case RenderStatus::Done: return "done";
        case RenderStatus::Failed: return "failed";
        case RenderStatus::Cancelled: return "cancelled";
    }
    return "none";
}

namespace {

RenderStatus render_status_from(std::string_view text) {
    for (const auto s : {RenderStatus::None, RenderStatus::Rendering, RenderStatus::Done, RenderStatus::Failed, RenderStatus::Cancelled}) {
        if (to_string(s) == text) return s;
    }
    return RenderStatus::Failed;
}

bool is_rendering(SQLite::Database& db, const std::string& id) {
    SQLite::Statement q(db, "SELECT render_status FROM podcasts WHERE id = ?");
    q.bind(1, id);
    return q.executeStep() && q.getColumn(0).getString() == "rendering";
}

PodcastStatus podcast_status_from(std::string_view text) {
    for (const auto s : {PodcastStatus::Generating, PodcastStatus::Ready, PodcastStatus::Failed, PodcastStatus::Cancelled}) {
        if (to_string(s) == text) return s;
    }
    return PodcastStatus::Failed;
}

// Returns the status, or NotFound.
Result<PodcastStatus> podcast_status(SQLite::Database& db, const std::string& id) {
    SQLite::Statement q(db, "SELECT status FROM podcasts WHERE id = ?");
    q.bind(1, id);
    if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such podcast"};
    return podcast_status_from(q.getColumn(0).getString());
}

void write_turns(SQLite::Database& db, const std::string& id, const PodcastScript& script) {
    SQLite::Statement del(db, "DELETE FROM podcast_turns WHERE podcast_id = ?");
    del.bind(1, id);
    del.exec();
    int index = 0;
    for (const auto& turn : script.turns) {
        SQLite::Statement ins(db, "INSERT INTO podcast_turns (podcast_id, idx, speaker, text) VALUES (?, ?, ?, ?)");
        ins.bind(1, id);
        ins.bind(2, index++);
        ins.bind(3, std::string(to_id(turn.speaker)));
        ins.bind(4, turn.text);
        ins.exec();
    }
}

}  // namespace

Result<void> SqliteLessonRepository::create_podcast(const NewPodcast& podcast) {
    if (podcast.id.empty()) return Error{ErrorCode::InvalidArgument, "podcast id is empty"};
    const std::lock_guard lock(impl_->mutex);
    try {
        if (podcast_status(*impl_->db, podcast.id)) return Error{ErrorCode::Conflict, "a podcast with this id already exists"};
        const auto now = impl_->now();
        SQLite::Statement q(*impl_->db,
                            "INSERT INTO podcasts (id, status, language, host_count, target_minutes, presenter_voice, "
                            "expert_voice, student_voice, created_at, updated_at) VALUES (?, 'generating', ?, ?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, podcast.id);
        q.bind(2, podcast.language);
        q.bind(3, podcast.host_count);
        q.bind(4, podcast.target_minutes);
        q.bind(5, podcast.voices.presenter);
        q.bind(6, podcast.voices.expert);
        q.bind(7, podcast.voices.student);
        q.bind(8, static_cast<std::int64_t>(now));
        q.bind(9, static_cast<std::int64_t>(now));
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::save_generated(const std::string& id, const PodcastScript& script) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        auto status = podcast_status(*impl_->db, id);
        if (!status) return status.error();
        if (*status != PodcastStatus::Generating) return Error{ErrorCode::Conflict, "the podcast has already finished"};
        write_turns(*impl_->db, id, script);
        SQLite::Statement q(*impl_->db, "UPDATE podcasts SET status = 'ready', title = ?, updated_at = ? WHERE id = ?");
        q.bind(1, script.title);
        q.bind(2, static_cast<std::int64_t>(impl_->now()));
        q.bind(3, id);
        q.exec();
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::replace_script(const std::string& id, const PodcastScript& script) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        auto status = podcast_status(*impl_->db, id);
        if (!status) return status.error();
        if (*status != PodcastStatus::Ready) return Error{ErrorCode::Conflict, "only a finished script can be edited"};
        if (is_rendering(*impl_->db, id)) return Error{ErrorCode::Conflict, "the episode is being voiced; wait or cancel first"};

        // Turns that did not change keep their voiced file, so only edited turns need voicing again.
        struct Old {
            std::string speaker, text, hash;
            int ms;
            bool used;
        };
        std::vector<Old> old;
        {
            SQLite::Statement q(*impl_->db, "SELECT speaker, text, audio_hash, duration_ms FROM podcast_turns WHERE podcast_id = ? ORDER BY idx");
            q.bind(1, id);
            while (q.executeStep()) old.push_back({q.getColumn(0).getString(), q.getColumn(1).getString(), q.getColumn(2).getString(), q.getColumn(3).getInt(), false});
        }
        write_turns(*impl_->db, id, script);
        int index = 0;
        for (const auto& turn : script.turns) {
            const std::string speaker(to_id(turn.speaker));
            for (auto& o : old) {
                if (!o.used && !o.hash.empty() && o.speaker == speaker && o.text == turn.text) {
                    o.used = true;
                    SQLite::Statement u(*impl_->db, "UPDATE podcast_turns SET audio_hash = ?, duration_ms = ? WHERE podcast_id = ? AND idx = ?");
                    u.bind(1, o.hash);
                    u.bind(2, o.ms);
                    u.bind(3, id);
                    u.bind(4, index);
                    u.exec();
                    break;
                }
            }
            ++index;
        }
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET title = ?, render_status = 'none', episode_hash = '', episode_ms = 0, "
                            "render_error_code = '', render_error_message = '', updated_at = ? WHERE id = ?");
        q.bind(1, script.title);
        q.bind(2, static_cast<std::int64_t>(impl_->now()));
        q.bind(3, id);
        q.exec();
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::set_voices(const std::string& id, const HostVoices& voices) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        auto status = podcast_status(*impl_->db, id);
        if (!status) return status.error();
        if (*status != PodcastStatus::Ready) return Error{ErrorCode::Conflict, "voices can be changed once the script is ready"};
        if (is_rendering(*impl_->db, id)) return Error{ErrorCode::Conflict, "the episode is being voiced; wait or cancel first"};
        bool changed = false;
        {
            SQLite::Statement q(*impl_->db, "SELECT presenter_voice, expert_voice, student_voice FROM podcasts WHERE id = ?");
            q.bind(1, id);
            if (q.executeStep()) {
                changed = q.getColumn(0).getString() != voices.presenter || q.getColumn(1).getString() != voices.expert ||
                          q.getColumn(2).getString() != voices.student;
            }
        }
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET presenter_voice = ?, expert_voice = ?, student_voice = ?, updated_at = ? WHERE id = ?");
        q.bind(1, voices.presenter);
        q.bind(2, voices.expert);
        q.bind(3, voices.student);
        q.bind(4, static_cast<std::int64_t>(impl_->now()));
        q.bind(5, id);
        q.exec();
        if (changed) {  // old audio was spoken by other voices
            SQLite::Statement clear(*impl_->db, "UPDATE podcast_turns SET audio_hash = '', duration_ms = 0 WHERE podcast_id = ?");
            clear.bind(1, id);
            clear.exec();
            SQLite::Statement ep(*impl_->db,
                                 "UPDATE podcasts SET render_status = 'none', episode_hash = '', episode_ms = 0, render_error_code = '', "
                                 "render_error_message = '' WHERE id = ?");
            ep.bind(1, id);
            ep.exec();
        }
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::finish_podcast(const std::string& id, PodcastStatus status, const std::optional<Error>& error) {
    if (status != PodcastStatus::Failed && status != PodcastStatus::Cancelled) {
        return Error{ErrorCode::InvalidArgument, "finish_podcast only records failure or cancellation"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET status = ?, error_code = ?, error_message = ?, updated_at = ? "
                            "WHERE id = ? AND status = 'generating'");
        q.bind(1, std::string(to_string(status)));
        q.bind(2, error ? std::string(to_string(error->code)) : std::string());
        q.bind(3, error ? error->message : std::string());
        q.bind(4, static_cast<std::int64_t>(impl_->now()));
        q.bind(5, id);
        if (q.exec() == 1) return ok();
        if (!podcast_status(*impl_->db, id)) return Error{ErrorCode::NotFound, "no such podcast"};
        return Error{ErrorCode::Conflict, "the podcast has already finished"};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<PodcastRecord> SqliteLessonRepository::get_podcast(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT status, title, language, host_count, target_minutes, presenter_voice, expert_voice, "
                            "student_voice, error_code, error_message, created_at, updated_at, render_status, episode_hash, episode_ms, "
                            "render_error_code, render_error_message FROM podcasts WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such podcast"};
        PodcastRecord r;
        r.id = id;
        r.status = podcast_status_from(q.getColumn(0).getString());
        r.title = q.getColumn(1).getString();
        r.language = q.getColumn(2).getString();
        r.host_count = q.getColumn(3).getInt();
        r.target_minutes = q.getColumn(4).getInt();
        r.voices.presenter = q.getColumn(5).getString();
        r.voices.expert = q.getColumn(6).getString();
        r.voices.student = q.getColumn(7).getString();
        r.error_code = q.getColumn(8).getString();
        r.error_message = q.getColumn(9).getString();
        r.created_at = q.getColumn(10).getInt64();
        r.updated_at = q.getColumn(11).getInt64();
        r.render = render_status_from(q.getColumn(12).getString());
        r.episode_hash = q.getColumn(13).getString();
        r.episode_ms = q.getColumn(14).getInt();
        r.render_error_code = q.getColumn(15).getString();
        r.render_error_message = q.getColumn(16).getString();
        SQLite::Statement t(*impl_->db, "SELECT speaker, text, audio_hash, duration_ms FROM podcast_turns WHERE podcast_id = ? ORDER BY idx");
        t.bind(1, id);
        while (t.executeStep()) {
            const auto role = host_role_from_id(t.getColumn(0).getString());
            if (!role) return Error{ErrorCode::Internal, "stored podcast has an unknown speaker"};
            r.turns.push_back({*role, t.getColumn(1).getString()});
            r.audio.push_back({t.getColumn(2).getString(), t.getColumn(3).getInt()});
        }
        return r;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<PodcastSummary>> SqliteLessonRepository::list_podcasts(int limit, int offset) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT p.id, p.status, p.title, p.language, p.host_count, p.target_minutes, p.created_at, "
                            "(SELECT COUNT(*) FROM podcast_turns t WHERE t.podcast_id = p.id) "
                            "FROM podcasts p ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?");
        q.bind(1, std::clamp(limit, 1, 100));
        q.bind(2, std::max(offset, 0));
        std::vector<PodcastSummary> out;
        while (q.executeStep()) {
            PodcastSummary s;
            s.id = q.getColumn(0).getString();
            s.status = podcast_status_from(q.getColumn(1).getString());
            s.title = q.getColumn(2).getString();
            s.language = q.getColumn(3).getString();
            s.host_count = q.getColumn(4).getInt();
            s.target_minutes = q.getColumn(5).getInt();
            s.created_at = q.getColumn(6).getInt64();
            s.turn_count = q.getColumn(7).getInt();
            out.push_back(std::move(s));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::remove_podcast(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM podcasts WHERE id = ?");
        q.bind(1, id);
        if (q.exec() == 0) return Error{ErrorCode::NotFound, "no such podcast"};
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<bool> SqliteLessonRepository::audio_in_use(const std::string& hash) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT 1 WHERE EXISTS (SELECT 1 FROM segments WHERE audio_hash = ?1) "
                            "OR EXISTS (SELECT 1 FROM tutor_turns WHERE audio_hash = ?1) "
                            "OR EXISTS (SELECT 1 FROM podcast_turns WHERE audio_hash = ?1) "
                            "OR EXISTS (SELECT 1 FROM podcasts WHERE episode_hash = ?1)");
        q.bind(1, hash);
        return q.executeStep();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<int> SqliteLessonRepository::fail_interrupted_podcasts() {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET status = 'failed', error_code = 'internal', error_message = 'interrupted', "
                            "updated_at = ? WHERE status = 'generating'");
        q.bind(1, static_cast<std::int64_t>(impl_->now()));
        int count = q.exec();
        SQLite::Statement r(*impl_->db,
                            "UPDATE podcasts SET render_status = 'failed', render_error_code = 'internal', "
                            "render_error_message = 'interrupted', updated_at = ? WHERE render_status = 'rendering'");
        r.bind(1, static_cast<std::int64_t>(impl_->now()));
        count += r.exec();
        transaction.commit();
        return count;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::begin_render(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET render_status = 'rendering', episode_hash = '', episode_ms = 0, "
                            "render_error_code = '', render_error_message = '', updated_at = ? "
                            "WHERE id = ? AND status = 'ready' AND render_status != 'rendering'");
        q.bind(1, static_cast<std::int64_t>(impl_->now()));
        q.bind(2, id);
        if (q.exec() == 1) return ok();
        auto status = podcast_status(*impl_->db, id);
        if (!status) return status.error();
        return Error{ErrorCode::Conflict, *status == PodcastStatus::Ready ? "the episode is already being voiced"
                                                                         : "the script is not ready yet"};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::set_turn_audio(const std::string& id, int index, const TurnAudio& audio) {
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!podcast_status(*impl_->db, id)) return Error{ErrorCode::NotFound, "no such podcast"};
        if (!is_rendering(*impl_->db, id)) return Error{ErrorCode::Conflict, "the episode is not being voiced"};
        SQLite::Statement q(*impl_->db, "UPDATE podcast_turns SET audio_hash = ?, duration_ms = ? WHERE podcast_id = ? AND idx = ?");
        q.bind(1, audio.hash);
        q.bind(2, audio.duration_ms);
        q.bind(3, id);
        q.bind(4, index);
        if (q.exec() != 1) return Error{ErrorCode::InvalidArgument, "no such turn"};
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::finish_render(const std::string& id, RenderStatus status, const std::string& episode_hash,
                                                   int episode_ms, const std::optional<Error>& error) {
    if (status == RenderStatus::None || status == RenderStatus::Rendering) {
        return Error{ErrorCode::InvalidArgument, "finish_render needs a final status"};
    }
    if (status == RenderStatus::Done && episode_hash.empty()) return Error{ErrorCode::InvalidArgument, "a finished episode needs its audio"};
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE podcasts SET render_status = ?, episode_hash = ?, episode_ms = ?, render_error_code = ?, "
                            "render_error_message = ?, updated_at = ? WHERE id = ? AND render_status = 'rendering'");
        q.bind(1, std::string(to_string(status)));
        q.bind(2, status == RenderStatus::Done ? episode_hash : std::string());
        q.bind(3, status == RenderStatus::Done ? episode_ms : 0);
        q.bind(4, error ? std::string(to_string(error->code)) : std::string());
        q.bind(5, error ? error->message : std::string());
        q.bind(6, static_cast<std::int64_t>(impl_->now()));
        q.bind(7, id);
        if (q.exec() == 1) return ok();
        if (!podcast_status(*impl_->db, id)) return Error{ErrorCode::NotFound, "no such podcast"};
        return Error{ErrorCode::Conflict, "the episode is not being voiced"};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

// ---------------------------------------------------------------- sessions

std::string_view to_string(SessionStatus status) noexcept {
    switch (status) {
        case SessionStatus::Planning: return "planning";
        case SessionStatus::Running: return "running";
        case SessionStatus::Completed: return "completed";
        case SessionStatus::Failed: return "failed";
        case SessionStatus::Cancelled: return "cancelled";
    }
    return "planning";
}

std::string_view to_string(PartStatus status) noexcept {
    switch (status) {
        case PartStatus::Pending: return "pending";
        case PartStatus::Generating: return "generating";
        case PartStatus::Ready: return "ready";
        case PartStatus::Failed: return "failed";
    }
    return "pending";
}

namespace {

SessionStatus session_status_from(std::string_view text) {
    for (const auto s : {SessionStatus::Planning, SessionStatus::Running, SessionStatus::Completed, SessionStatus::Failed,
                         SessionStatus::Cancelled}) {
        if (to_string(s) == text) return s;
    }
    return SessionStatus::Failed;
}

PartStatus part_status_from(std::string_view text) {
    for (const auto s : {PartStatus::Pending, PartStatus::Generating, PartStatus::Ready, PartStatus::Failed}) {
        if (to_string(s) == text) return s;
    }
    return PartStatus::Failed;
}

Result<SessionStatus> session_status(SQLite::Database& db, const std::string& id) {
    SQLite::Statement q(db, "SELECT status FROM sessions WHERE id = ?");
    q.bind(1, id);
    if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such session"};
    return session_status_from(q.getColumn(0).getString());
}

}  // namespace

Result<void> SqliteLessonRepository::create_session(const NewSession& session) {
    if (session.id.empty()) return Error{ErrorCode::InvalidArgument, "session id is empty"};
    const std::lock_guard lock(impl_->mutex);
    try {
        if (session_status(*impl_->db, session.id)) return Error{ErrorCode::Conflict, "a session with this id already exists"};
        const auto now = static_cast<std::int64_t>(impl_->now());
        SQLite::Statement q(*impl_->db,
                            "INSERT INTO sessions (id, status, language, level, voice, notes, target_minutes, created_at, updated_at) "
                            "VALUES (?, 'planning', ?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, session.id);
        q.bind(2, session.language);
        q.bind(3, session.level);
        q.bind(4, session.voice);
        q.bind(5, session.notes);
        q.bind(6, session.target_minutes);
        q.bind(7, now);
        q.bind(8, now);
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::save_plan(const std::string& id, const LongFormPlan& plan) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        auto status = session_status(*impl_->db, id);
        if (!status) return status.error();
        if (*status != SessionStatus::Planning) return Error{ErrorCode::Conflict, "the session already has a plan or has finished"};
        int index = 0;
        for (const auto& part : plan.parts) {
            SQLite::Statement ins(*impl_->db,
                                  "INSERT INTO session_parts (session_id, idx, title, focus, minutes, status) VALUES (?, ?, ?, ?, ?, 'pending')");
            ins.bind(1, id);
            ins.bind(2, index++);
            ins.bind(3, part.title);
            ins.bind(4, part.focus);
            ins.bind(5, part.minutes);
            ins.exec();
        }
        SQLite::Statement q(*impl_->db, "UPDATE sessions SET status = 'running', title = ?, updated_at = ? WHERE id = ?");
        q.bind(1, plan.title);
        q.bind(2, static_cast<std::int64_t>(impl_->now()));
        q.bind(3, id);
        q.exec();
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::set_part(const std::string& id, int index, PartStatus status, const std::string& lesson_id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        auto session = session_status(*impl_->db, id);
        if (!session) return session.error();
        SQLite::Statement q(*impl_->db, "UPDATE session_parts SET status = ?, lesson_id = ? WHERE session_id = ? AND idx = ?");
        q.bind(1, std::string(to_string(status)));
        q.bind(2, lesson_id);
        q.bind(3, id);
        q.bind(4, index);
        if (q.exec() != 1) return Error{ErrorCode::InvalidArgument, "the session has no such part"};
        SQLite::Statement touch(*impl_->db, "UPDATE sessions SET updated_at = ? WHERE id = ?");
        touch.bind(1, static_cast<std::int64_t>(impl_->now()));
        touch.bind(2, id);
        touch.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::set_playing_part(const std::string& id, int index) {
    const std::lock_guard lock(impl_->mutex);
    try {
        auto session = session_status(*impl_->db, id);
        if (!session) return session.error();
        SQLite::Statement count(*impl_->db, "SELECT COUNT(*) FROM session_parts WHERE session_id = ?");
        count.bind(1, id);
        count.executeStep();
        const int parts = count.getColumn(0).getInt();
        SQLite::Statement q(*impl_->db, "UPDATE sessions SET playing_part = ?, updated_at = ? WHERE id = ?");
        q.bind(1, std::clamp(index, 0, std::max(parts - 1, 0)));
        q.bind(2, static_cast<std::int64_t>(impl_->now()));
        q.bind(3, id);
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::finish_session(const std::string& id, SessionStatus status, const std::optional<Error>& error) {
    if (status == SessionStatus::Planning || status == SessionStatus::Running) {
        return Error{ErrorCode::InvalidArgument, "a session cannot be finished as planning or running"};
    }
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE sessions SET status = ?, error_code = ?, error_message = ?, updated_at = ? "
                            "WHERE id = ? AND status IN ('planning','running')");
        q.bind(1, std::string(to_string(status)));
        q.bind(2, error ? std::string(podclass::to_string(error->code)) : std::string());
        q.bind(3, error ? error->message : std::string());
        q.bind(4, static_cast<std::int64_t>(impl_->now()));
        q.bind(5, id);
        if (q.exec() == 1) return ok();
        auto existing = session_status(*impl_->db, id);
        if (!existing) return existing.error();
        return Error{ErrorCode::Conflict, "the session has already finished"};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::reopen_session(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        auto status = session_status(*impl_->db, id);
        if (!status) return status.error();
        if (*status != SessionStatus::Failed && *status != SessionStatus::Cancelled) {
            return Error{ErrorCode::Conflict, "only a failed or cancelled session can be resumed"};
        }
        SQLite::Statement count(*impl_->db, "SELECT COUNT(*) FROM session_parts WHERE session_id = ?");
        count.bind(1, id);
        count.executeStep();
        if (count.getColumn(0).getInt() == 0) {
            return Error{ErrorCode::Conflict, "the session never got an outline; start a new one"};
        }
        SQLite::Statement parts(*impl_->db,
                                "UPDATE session_parts SET status = 'pending', lesson_id = '' WHERE session_id = ? AND status != 'ready'");
        parts.bind(1, id);
        parts.exec();
        SQLite::Statement q(*impl_->db,
                            "UPDATE sessions SET status = 'running', error_code = '', error_message = '', updated_at = ? WHERE id = ?");
        q.bind(1, static_cast<std::int64_t>(impl_->now()));
        q.bind(2, id);
        q.exec();
        transaction.commit();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<SessionRecord> SqliteLessonRepository::get_session(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT status, title, language, level, voice, target_minutes, playing_part, error_code, error_message, "
                            "created_at, updated_at FROM sessions WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such session"};
        SessionRecord r;
        r.id = id;
        r.status = session_status_from(q.getColumn(0).getString());
        r.title = q.getColumn(1).getString();
        r.language = q.getColumn(2).getString();
        r.level = q.getColumn(3).getString();
        r.voice = q.getColumn(4).getString();
        r.target_minutes = q.getColumn(5).getInt();
        r.playing_part = q.getColumn(6).getInt();
        r.error_code = q.getColumn(7).getString();
        r.error_message = q.getColumn(8).getString();
        r.created_at = q.getColumn(9).getInt64();
        r.updated_at = q.getColumn(10).getInt64();
        SQLite::Statement p(*impl_->db, "SELECT title, focus, minutes, lesson_id, status FROM session_parts WHERE session_id = ? ORDER BY idx");
        p.bind(1, id);
        while (p.executeStep()) {
            r.parts.push_back({p.getColumn(0).getString(), p.getColumn(1).getString(), p.getColumn(2).getInt(),
                               p.getColumn(3).getString(), part_status_from(p.getColumn(4).getString())});
        }
        return r;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::string> SqliteLessonRepository::session_notes(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT notes FROM sessions WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such session"};
        return q.getColumn(0).getString();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<SessionSummary>> SqliteLessonRepository::list_sessions(int limit, int offset) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT s.id, s.status, s.title, s.language, s.target_minutes, s.created_at, "
                            "(SELECT COUNT(*) FROM session_parts p WHERE p.session_id = s.id), "
                            "(SELECT COUNT(*) FROM session_parts p WHERE p.session_id = s.id AND p.status = 'ready') "
                            "FROM sessions s ORDER BY s.created_at DESC, s.rowid DESC LIMIT ? OFFSET ?");
        q.bind(1, std::clamp(limit, 1, 100));
        q.bind(2, std::max(offset, 0));
        std::vector<SessionSummary> out;
        while (q.executeStep()) {
            SessionSummary s;
            s.id = q.getColumn(0).getString();
            s.status = session_status_from(q.getColumn(1).getString());
            s.title = q.getColumn(2).getString();
            s.language = q.getColumn(3).getString();
            s.target_minutes = q.getColumn(4).getInt();
            s.created_at = q.getColumn(5).getInt64();
            s.part_count = q.getColumn(6).getInt();
            s.parts_ready = q.getColumn(7).getInt();
            out.push_back(std::move(s));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::remove_session(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM sessions WHERE id = ?");
        q.bind(1, id);
        if (q.exec() == 0) return Error{ErrorCode::NotFound, "no such session"};
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<std::string>> SqliteLessonRepository::session_of_lesson(const std::string& lesson_id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT session_id FROM session_parts WHERE lesson_id = ? LIMIT 1");
        q.bind(1, lesson_id);
        if (!q.executeStep()) return std::optional<std::string>{};
        return std::optional<std::string>{q.getColumn(0).getString()};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<int> SqliteLessonRepository::fail_interrupted_sessions() {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Transaction transaction(*impl_->db);
        SQLite::Statement parts(*impl_->db, "UPDATE session_parts SET status = 'failed' WHERE status = 'generating'");
        parts.exec();
        SQLite::Statement q(*impl_->db,
                            "UPDATE sessions SET status = 'failed', error_code = 'internal', error_message = 'interrupted', "
                            "updated_at = ? WHERE status IN ('planning','running')");
        q.bind(1, static_cast<std::int64_t>(impl_->now()));
        const int count = q.exec();
        transaction.commit();
        return count;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

// ---------------------------------------------------------------- listening progress, bookmarks, library

std::string_view to_string(ItemKind kind) noexcept {
    switch (kind) {
        case ItemKind::Lesson: return "lesson";
        case ItemKind::Podcast: return "podcast";
        case ItemKind::Session: return "session";
    }
    return "lesson";
}

std::optional<ItemKind> item_kind_from(std::string_view text) noexcept {
    for (const auto k : {ItemKind::Lesson, ItemKind::Podcast, ItemKind::Session}) {
        if (to_string(k) == text) return k;
    }
    return std::nullopt;
}

namespace {

std::string escape_like(std::string_view text) {
    std::string out;
    for (const char c : text) {
        if (c == '%' || c == '_' || c == '\\') out += '\\';
        out += c;
    }
    return out;
}

}  // namespace

Result<std::optional<std::vector<int>>> SqliteLessonRepository::item_shape(ItemKind kind, const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        std::vector<int> shape;
        if (kind == ItemKind::Lesson) {
            SQLite::Statement exists(*impl_->db, "SELECT 1 FROM lessons WHERE id = ?");
            exists.bind(1, id);
            if (!exists.executeStep()) return std::optional<std::vector<int>>{};
            SQLite::Statement q(*impl_->db, "SELECT COUNT(*) FROM segments WHERE lesson_id = ?");
            q.bind(1, id);
            q.executeStep();
            shape.push_back(q.getColumn(0).getInt());
        } else if (kind == ItemKind::Podcast) {
            SQLite::Statement exists(*impl_->db, "SELECT 1 FROM podcasts WHERE id = ?");
            exists.bind(1, id);
            if (!exists.executeStep()) return std::optional<std::vector<int>>{};
            SQLite::Statement q(*impl_->db, "SELECT COUNT(*) FROM podcast_turns WHERE podcast_id = ?");
            q.bind(1, id);
            q.executeStep();
            shape.push_back(q.getColumn(0).getInt());
        } else {
            SQLite::Statement exists(*impl_->db, "SELECT 1 FROM sessions WHERE id = ?");
            exists.bind(1, id);
            if (!exists.executeStep()) return std::optional<std::vector<int>>{};
            SQLite::Statement q(*impl_->db,
                                "SELECT (SELECT COUNT(*) FROM segments s WHERE s.lesson_id = p.lesson_id) "
                                "FROM session_parts p WHERE p.session_id = ? ORDER BY p.idx");
            q.bind(1, id);
            while (q.executeStep()) shape.push_back(q.getColumn(0).getInt());
        }
        return std::optional<std::vector<int>>{std::move(shape)};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::save_progress(ItemKind kind, const std::string& id, const ListenPosition& position, bool completed) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "INSERT INTO listening_progress (kind, item_id, part, segment, offset_ms, completed, updated_at) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?) "
                            "ON CONFLICT(kind, item_id) DO UPDATE SET part = excluded.part, segment = excluded.segment, "
                            "offset_ms = excluded.offset_ms, completed = excluded.completed, updated_at = excluded.updated_at");
        q.bind(1, std::string(to_string(kind)));
        q.bind(2, id);
        q.bind(3, position.part);
        q.bind(4, position.segment);
        q.bind(5, position.offset_ms);
        q.bind(6, completed ? 1 : 0);
        q.bind(7, static_cast<std::int64_t>(impl_->now()));
        q.exec();
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<Progress>> SqliteLessonRepository::get_progress(ItemKind kind, const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT part, segment, offset_ms, completed, updated_at FROM listening_progress WHERE kind = ? AND item_id = ?");
        q.bind(1, std::string(to_string(kind)));
        q.bind(2, id);
        if (!q.executeStep()) return std::optional<Progress>{};
        Progress p;
        p.position = {q.getColumn(0).getInt(), q.getColumn(1).getInt(), q.getColumn(2).getInt()};
        p.completed = q.getColumn(3).getInt() != 0;
        p.updated_at = q.getColumn(4).getInt64();
        return std::optional<Progress>{p};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::string> SqliteLessonRepository::add_bookmark(const NewBookmark& bookmark) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement count(*impl_->db, "SELECT COUNT(*) FROM bookmarks WHERE kind = ? AND item_id = ?");
        count.bind(1, std::string(to_string(bookmark.kind)));
        count.bind(2, bookmark.item_id);
        count.executeStep();
        if (count.getColumn(0).getInt() >= kMaxBookmarksPerItem) {
            return Error{ErrorCode::Conflict, "this item already has " + std::to_string(kMaxBookmarksPerItem) + " bookmarks"};
        }
        const std::string id = "bm_" + util::random_hex(16);
        SQLite::Statement q(*impl_->db,
                            "INSERT INTO bookmarks (id, kind, item_id, part, segment, offset_ms, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, id);
        q.bind(2, std::string(to_string(bookmark.kind)));
        q.bind(3, bookmark.item_id);
        q.bind(4, bookmark.position.part);
        q.bind(5, bookmark.position.segment);
        q.bind(6, bookmark.position.offset_ms);
        q.bind(7, bookmark.note);
        q.bind(8, static_cast<std::int64_t>(impl_->now()));
        q.exec();
        return id;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<Bookmark>> SqliteLessonRepository::list_bookmarks(ItemKind kind, const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "SELECT id, part, segment, offset_ms, note, created_at FROM bookmarks WHERE kind = ? AND item_id = ? "
                            "ORDER BY rowid");
        q.bind(1, std::string(to_string(kind)));
        q.bind(2, id);
        std::vector<Bookmark> out;
        while (q.executeStep()) {
            Bookmark b;
            b.id = q.getColumn(0).getString();
            b.kind = kind;
            b.item_id = id;
            b.position = {q.getColumn(1).getInt(), q.getColumn(2).getInt(), q.getColumn(3).getInt()};
            b.note = q.getColumn(4).getString();
            b.created_at = q.getColumn(5).getInt64();
            out.push_back(std::move(b));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::remove_bookmark(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM bookmarks WHERE id = ?");
        q.bind(1, id);
        if (q.exec() == 0) return Error{ErrorCode::NotFound, "no such bookmark"};
        return ok();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<LibraryItem>> SqliteLessonRepository::list_library(const LibraryQuery& query) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "WITH items AS ("
                            " SELECT 'lesson' AS kind, l.id AS id, l.title AS title, l.language AS language, l.status AS status,"
                            "  l.created_at AS created_at, COALESCE((SELECT SUM(duration_ms) FROM segments s WHERE s.lesson_id = l.id), 0) AS duration_ms,"
                            "  1 AS parts FROM lessons l WHERE l.id NOT IN (SELECT lesson_id FROM session_parts WHERE lesson_id != '')"
                            " UNION ALL"
                            " SELECT 'podcast', p.id, p.title, p.language, p.status, p.created_at, p.episode_ms, 1 FROM podcasts p"
                            " UNION ALL"
                            " SELECT 'session', s.id, s.title, s.language, s.status, s.created_at,"
                            "  COALESCE((SELECT SUM(minutes) FROM session_parts sp WHERE sp.session_id = s.id), s.target_minutes) * 60000,"
                            "  (SELECT COUNT(*) FROM session_parts sp WHERE sp.session_id = s.id) FROM sessions s)"
                            " SELECT i.kind, i.id, i.title, i.language, i.status, i.created_at, i.duration_ms, i.parts,"
                            "  pr.part, pr.segment, pr.offset_ms, pr.completed, pr.updated_at,"
                            "  (SELECT COUNT(*) FROM bookmarks b WHERE b.kind = i.kind AND b.item_id = i.id)"
                            " FROM items i LEFT JOIN listening_progress pr ON pr.kind = i.kind AND pr.item_id = i.id"
                            " WHERE (?1 = '' OR i.kind = ?1)"
                            "  AND (?2 = '' OR i.title LIKE ?2 ESCAPE '\\')"
                            "  AND (?3 = 0 OR (pr.item_id IS NOT NULL AND pr.completed = 0))"
                            " ORDER BY CASE WHEN ?3 = 1 THEN pr.updated_at ELSE i.created_at END DESC, i.id DESC"
                            " LIMIT ?4 OFFSET ?5");
        q.bind(1, query.kind ? std::string(to_string(*query.kind)) : std::string());
        q.bind(2, query.text.empty() ? std::string() : "%" + escape_like(query.text) + "%");
        q.bind(3, query.in_progress ? 1 : 0);
        q.bind(4, std::clamp(query.limit, 1, 100));
        q.bind(5, std::max(query.offset, 0));
        std::vector<LibraryItem> out;
        while (q.executeStep()) {
            LibraryItem item;
            item.kind = item_kind_from(q.getColumn(0).getString()).value_or(ItemKind::Lesson);
            item.id = q.getColumn(1).getString();
            item.title = q.getColumn(2).getString();
            item.language = q.getColumn(3).getString();
            item.status = q.getColumn(4).getString();
            item.created_at = q.getColumn(5).getInt64();
            item.duration_ms = q.getColumn(6).getInt64();
            item.part_count = q.getColumn(7).getInt();
            if (!q.getColumn(8).isNull()) {
                Progress p;
                p.position = {q.getColumn(8).getInt(), q.getColumn(9).getInt(), q.getColumn(10).getInt()};
                p.completed = q.getColumn(11).getInt() != 0;
                p.updated_at = q.getColumn(12).getInt64();
                item.progress = p;
            }
            item.bookmark_count = q.getColumn(13).getInt();
            out.push_back(std::move(item));
        }
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

}  // namespace podclass::storage

// ---------------------------------------------------------------------------------------------------------------
// IReviewRepository
namespace podclass::storage {
namespace {

const char* kConceptColumns =
    "c.id, c.lesson_id, c.segment_index, l.title, c.front, c.back, c.ease, c.interval_days, c.reps, c.lapses, "
    "c.p_known, c.due_at, c.last_reviewed_at";

Concept read_concept(SQLite::Statement& q) {
    Concept c;
    c.id = q.getColumn(0).getString();
    c.lesson_id = q.getColumn(1).getString();
    c.segment_index = q.getColumn(2).getInt();
    c.lesson_title = q.getColumn(3).getString();
    c.front = q.getColumn(4).getString();
    c.back = q.getColumn(5).getString();
    c.schedule.ease = q.getColumn(6).getDouble();
    c.schedule.interval_days = q.getColumn(7).getInt();
    c.schedule.reps = q.getColumn(8).getInt();
    c.schedule.lapses = q.getColumn(9).getInt();
    c.p_known = q.getColumn(10).getDouble();
    c.due_at = q.getColumn(11).getInt64();
    c.last_reviewed_at = q.getColumn(12).getInt64();
    return c;
}

std::string card_front(const std::string& title, SegmentKind kind) {
    const std::string what = [&] {
        switch (kind) {
            case SegmentKind::Intuition: return "the intuition";
            case SegmentKind::Definition: return "the definition";
            case SegmentKind::EquationWalkthrough: return "the equation, step by step";
            case SegmentKind::WorkedExample: return "the worked example";
            case SegmentKind::CodeWalkthrough: return "the code, step by step";
            default: return "this part";
        }
    }();
    return (title.empty() ? std::string("Lesson") : title) + " - recall " + what;
}

}  // namespace

Result<int> SqliteLessonRepository::sync_lesson(const std::string& lesson_id, std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        if (!impl_->lesson_exists(lesson_id)) return Error{ErrorCode::NotFound, "no such lesson"};
        SQLite::Transaction tx(*impl_->db);
        std::string title;
        {
            SQLite::Statement t(*impl_->db, "SELECT title FROM lessons WHERE id = ?");
            t.bind(1, lesson_id);
            if (t.executeStep()) title = t.getColumn(0).getString();
        }
        SQLite::Statement segs(*impl_->db, "SELECT idx, kind, display_text FROM segments WHERE lesson_id = ? ORDER BY idx");
        segs.bind(1, lesson_id);
        int added = 0;
        while (segs.executeStep()) {
            const auto kind = segment_kind_from_string(segs.getColumn(1).getString()).value_or(SegmentKind::Introduction);
            if (kind == SegmentKind::Introduction || kind == SegmentKind::Recap || kind == SegmentKind::Quiz) continue;
            SQLite::Statement ins(*impl_->db,
                                  "INSERT OR IGNORE INTO concepts (id, lesson_id, segment_index, front, back, due_at, created_at) "
                                  "VALUES (?, ?, ?, ?, ?, ?, ?)");
            ins.bind(1, "cpt_" + util::random_hex(16));
            ins.bind(2, lesson_id);
            ins.bind(3, segs.getColumn(0).getInt());
            ins.bind(4, card_front(title, kind));
            ins.bind(5, segs.getColumn(2).getString());
            ins.bind(6, now);
            ins.bind(7, now);
            added += ins.exec();
        }
        tx.commit();
        return added;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<Concept>> SqliteLessonRepository::due(std::int64_t now, int limit) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, std::string("SELECT ") + kConceptColumns +
                                            " FROM concepts c JOIN lessons l ON l.id = c.lesson_id WHERE c.due_at <= ? "
                                            "ORDER BY c.due_at, c.p_known, c.lesson_id, c.segment_index LIMIT ?");
        q.bind(1, now);
        q.bind(2, std::clamp(limit, 1, 50));
        std::vector<Concept> out;
        while (q.executeStep()) out.push_back(read_concept(q));
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<Concept> SqliteLessonRepository::get_concept(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, std::string("SELECT ") + kConceptColumns +
                                            " FROM concepts c JOIN lessons l ON l.id = c.lesson_id WHERE c.id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return Error{ErrorCode::NotFound, "no such card"};
        return read_concept(q);
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::save_review(const Concept& c) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db,
                            "UPDATE concepts SET ease = ?, interval_days = ?, reps = ?, lapses = ?, p_known = ?, due_at = ?, "
                            "last_reviewed_at = ? WHERE id = ?");
        q.bind(1, c.schedule.ease);
        q.bind(2, c.schedule.interval_days);
        q.bind(3, c.schedule.reps);
        q.bind(4, c.schedule.lapses);
        q.bind(5, c.p_known);
        q.bind(6, c.due_at);
        q.bind(7, c.last_reviewed_at);
        q.bind(8, c.id);
        if (q.exec() == 0) return Error{ErrorCode::NotFound, "no such card"};
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<MasterySummary> SqliteLessonRepository::summary(std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        MasterySummary out;
        SQLite::Statement q(*impl_->db,
                            "SELECT c.lesson_id, l.title, COUNT(*), SUM(c.due_at <= ?), AVG(c.p_known), SUM(c.p_known >= 0.85) "
                            "FROM concepts c JOIN lessons l ON l.id = c.lesson_id GROUP BY c.lesson_id ORDER BY l.created_at DESC");
        q.bind(1, now);
        double sum_p = 0;
        while (q.executeStep()) {
            LessonMastery m;
            m.lesson_id = q.getColumn(0).getString();
            m.title = q.getColumn(1).getString();
            m.cards = q.getColumn(2).getInt();
            m.due = q.getColumn(3).getInt();
            m.average_p_known = q.getColumn(4).getDouble();
            m.mastered = q.getColumn(5).getInt();
            out.total += m.cards;
            out.due += m.due;
            out.mastered += q.getColumn(5).getInt();
            sum_p += m.average_p_known * m.cards;
            out.lessons.push_back(std::move(m));
        }
        out.average_p_known = out.total > 0 ? sum_p / out.total : 0.0;
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

}  // namespace podclass::storage

// ---------------------------------------------------------------------------------------------------------------
// IAuthRepository
namespace podclass::storage {

Result<int> SqliteLessonRepository::count_users() {
    const std::lock_guard lock(impl_->mutex);
    try {
        return impl_->db->execAndGet("SELECT COUNT(*) FROM users").getInt();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::create_user(const User& u) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement taken(*impl_->db, "SELECT 1 FROM users WHERE username = ?");
        taken.bind(1, u.username);
        if (taken.executeStep()) return Error{ErrorCode::Conflict, "that username is already taken"};
        if (!u.email.empty()) {
            SQLite::Statement mail(*impl_->db, "SELECT 1 FROM users WHERE email = ?");
            mail.bind(1, u.email);
            if (mail.executeStep()) return Error{ErrorCode::Conflict, "an account with that email already exists"};
        }
        SQLite::Statement q(*impl_->db, "INSERT INTO users (id, username, salt_hex, hash_hex, iterations, created_at, email) VALUES (?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, u.id);
        q.bind(2, u.username);
        q.bind(3, u.salt_hex);
        q.bind(4, u.hash_hex);
        q.bind(5, u.iterations);
        q.bind(6, u.created_at);
        q.bind(7, u.email);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

namespace {
User read_user(SQLite::Statement& q) {
    User u;
    u.id = q.getColumn(0).getString();
    u.username = q.getColumn(1).getString();
    u.salt_hex = q.getColumn(2).getString();
    u.hash_hex = q.getColumn(3).getString();
    u.iterations = q.getColumn(4).getInt();
    u.created_at = q.getColumn(5).getInt64();
    u.email = q.getColumn(6).getString();
    return u;
}
}  // namespace

Result<std::optional<User>> SqliteLessonRepository::find_user(const std::string& username) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT id, username, salt_hex, hash_hex, iterations, created_at, email FROM users WHERE username = ?");
        q.bind(1, username);
        if (!q.executeStep()) return std::optional<User>{};
        return std::optional<User>{read_user(q)};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<User>> SqliteLessonRepository::find_user_by_email(const std::string& email) {
    const std::lock_guard lock(impl_->mutex);
    try {
        if (email.empty()) return std::optional<User>{};
        SQLite::Statement q(*impl_->db, "SELECT id, username, salt_hex, hash_hex, iterations, created_at, email FROM users WHERE email = ?");
        q.bind(1, email);
        if (!q.executeStep()) return std::optional<User>{};
        return std::optional<User>{read_user(q)};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<User>> SqliteLessonRepository::find_user_by_login(const std::string& login) {
    auto by_name = find_user(login);
    if (!by_name) return by_name.error();
    if (by_name->has_value()) return by_name;
    return find_user_by_email(login);
}

Result<void> SqliteLessonRepository::put_reset(const std::string& token_hash, const std::string& user_id, std::int64_t expires_at) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement drop(*impl_->db, "DELETE FROM password_resets WHERE user_id = ?");
        drop.bind(1, user_id);
        drop.exec();
        SQLite::Statement q(*impl_->db, "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)");
        q.bind(1, token_hash);
        q.bind(2, user_id);
        q.bind(3, expires_at);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<std::string>> SqliteLessonRepository::take_reset(const std::string& token_hash, std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        std::optional<std::string> user;
        {
            SQLite::Statement q(*impl_->db, "SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?");
            q.bind(1, token_hash);
            q.bind(2, now);
            if (q.executeStep()) user = q.getColumn(0).getString();
        }
        SQLite::Statement del(*impl_->db, "DELETE FROM password_resets WHERE token_hash = ? OR expires_at <= ?");
        del.bind(1, token_hash);
        del.bind(2, now);
        del.exec();
        return user;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<User>> SqliteLessonRepository::find_user_by_id(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT id, username, salt_hex, hash_hex, iterations, created_at, email FROM users WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return std::optional<User>{};
        return std::optional<User>{read_user(q)};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

namespace {
storage::OwnVoiceRecord own_voice_from(SQLite::Statement& q) {
    storage::OwnVoiceRecord r;
    r.id = q.getColumn(0).getString();
    r.user_id = q.getColumn(1).getString();
    r.name = q.getColumn(2).getString();
    r.language = q.getColumn(3).getString();
    r.created_at = q.getColumn(4).getInt64();
    r.consent_text = q.getColumn(5).getString();
    r.heard_text = q.getColumn(6).getString();
    r.reference_text = q.getColumn(7).getString();
    r.sample_ms = q.getColumn(8).getInt64();
    return r;
}
constexpr const char* kOwnVoiceColumns = "id, user_id, name, language, created_at, consent_text, heard_text, reference_text, sample_ms";
}  // namespace

Result<void> SqliteLessonRepository::put_own_voice(const OwnVoiceRecord& r) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, std::string("INSERT OR REPLACE INTO own_voices (") + kOwnVoiceColumns + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        q.bind(1, r.id);
        q.bind(2, r.user_id);
        q.bind(3, r.name);
        q.bind(4, r.language);
        q.bind(5, r.created_at);
        q.bind(6, r.consent_text);
        q.bind(7, r.heard_text);
        q.bind(8, r.reference_text);
        q.bind(9, r.sample_ms);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::vector<OwnVoiceRecord>> SqliteLessonRepository::list_own_voices() {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, std::string("SELECT ") + kOwnVoiceColumns + " FROM own_voices ORDER BY created_at");
        std::vector<OwnVoiceRecord> out;
        while (q.executeStep()) out.push_back(own_voice_from(q));
        return out;
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<OwnVoiceRecord>> SqliteLessonRepository::get_own_voice(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, std::string("SELECT ") + kOwnVoiceColumns + " FROM own_voices WHERE id = ?");
        q.bind(1, id);
        if (!q.executeStep()) return std::optional<OwnVoiceRecord>{};
        return std::optional<OwnVoiceRecord>{own_voice_from(q)};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::delete_own_voice(const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM own_voices WHERE id = ?");
        q.bind(1, id);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::claim(const std::string& kind, const std::string& id, const std::string& user_id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "INSERT OR IGNORE INTO ownership (kind, id, user_id) VALUES (?, ?, ?)");
        q.bind(1, kind);
        q.bind(2, id);
        q.bind(3, user_id);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<std::string>> SqliteLessonRepository::owner(const std::string& kind, const std::string& id) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT user_id FROM ownership WHERE kind = ? AND id = ?");
        q.bind(1, kind);
        q.bind(2, id);
        if (!q.executeStep()) return std::optional<std::string>{};
        return std::optional<std::string>{q.getColumn(0).getString()};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::put_session(const std::string& token_hash, const std::string& user_id, std::int64_t created_at,
                                                 std::int64_t expires_at) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)");
        q.bind(1, token_hash);
        q.bind(2, user_id);
        q.bind(3, created_at);
        q.bind(4, expires_at);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<std::optional<std::string>> SqliteLessonRepository::session_user(const std::string& token_hash, std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > ?");
        q.bind(1, token_hash);
        q.bind(2, now);
        if (!q.executeStep()) return std::optional<std::string>{};
        return std::optional<std::string>{q.getColumn(0).getString()};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::delete_session(const std::string& token_hash) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM auth_sessions WHERE token_hash = ?");
        q.bind(1, token_hash);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::purge_expired(std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM auth_sessions WHERE expires_at <= ?");
        q.bind(1, now);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::update_password(const std::string& user_id, const std::string& salt_hex,
                                                     const std::string& hash_hex, int iterations) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "UPDATE users SET salt_hex = ?, hash_hex = ?, iterations = ? WHERE id = ?");
        q.bind(1, salt_hex);
        q.bind(2, hash_hex);
        q.bind(3, iterations);
        q.bind(4, user_id);
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<void> SqliteLessonRepository::delete_sessions_of_user(const std::string& user_id, const std::string& keep_token_hash) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "DELETE FROM auth_sessions WHERE user_id = ? AND token_hash <> ?");
        q.bind(1, user_id);
        q.bind(2, keep_token_hash);  // empty string matches no real hash, so every session goes
        q.exec();
        return {};
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

Result<int> SqliteLessonRepository::count_sessions(const std::string& user_id, std::int64_t now) {
    const std::lock_guard lock(impl_->mutex);
    try {
        SQLite::Statement q(*impl_->db, "SELECT COUNT(*) FROM auth_sessions WHERE user_id = ? AND expires_at > ?");
        q.bind(1, user_id);
        q.bind(2, now);
        q.executeStep();
        return q.getColumn(0).getInt();
    } catch (const std::exception& e) {
        return db_error(e);
    }
}

}  // namespace podclass::storage
