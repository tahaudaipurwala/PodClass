#include "services/session_service.hpp"

#include <algorithm>
#include <array>

#include "domain/voice.hpp"
#include "util/ids.hpp"

namespace podclass::services {
namespace {

ErrorCode error_code_from(const std::string& name) {
    for (const auto code : {ErrorCode::InvalidArgument, ErrorCode::NotFound, ErrorCode::Conflict, ErrorCode::RateLimited,
                            ErrorCode::ProviderUnavailable, ErrorCode::Timeout, ErrorCode::Cancelled, ErrorCode::ParseError,
                            ErrorCode::ContentBlocked, ErrorCode::Internal}) {
        if (to_string(code) == name) return code;
    }
    return ErrorCode::Internal;
}

// Failures that a short wait can cure.
bool worth_retrying(ErrorCode code) {
    return code == ErrorCode::RateLimited || code == ErrorCode::ProviderUnavailable || code == ErrorCode::Timeout;
}

std::string joined_titles(const LongFormPlan& plan, std::size_t from, std::size_t to) {
    std::string out;
    for (std::size_t i = from; i < to; ++i) {
        if (!out.empty()) out += "; ";
        out += plan.parts[i].title;
    }
    return out;
}

}  // namespace

std::string build_part_brief(const LongFormPlan& plan, std::size_t index) {
    const auto n = plan.parts.size();
    const auto& part = plan.parts.at(index);
    const auto before = joined_titles(plan, 0, index);
    const auto after = joined_titles(plan, index + 1, n);
    return "This is part " + std::to_string(index + 1) + " of " + std::to_string(n) + " of the session \"" + plan.title +
           "\".\nPart title: " + part.title + "\nThis part must cover: " + part.focus +
           "\nPlanned length: about " + std::to_string(part.minutes) + " minutes.\nEarlier parts: " +
           (before.empty() ? "none, this is the first part" : before) + "\nLater parts: " +
           (after.empty() ? "none, this is the last part" : after);
}

SessionService::SessionService(std::shared_ptr<storage::ISessionRepository> sessions,
                               std::shared_ptr<storage::ILessonRepository> lessons,
                               std::shared_ptr<LessonService> lesson_service, std::shared_ptr<providers::ILLMProvider> llm,
                               SessionServiceOptions options)
    : sessions_(std::move(sessions)),
      lessons_(std::move(lessons)),
      lesson_service_(std::move(lesson_service)),
      planner_(std::move(llm)),
      options_(options),
      pool_(options.workers, options.max_queued, std::chrono::minutes(40)) {}

SessionService::~SessionService() { pool_.shutdown(); }

void SessionService::shutdown() { pool_.shutdown(); }

Result<std::string> SessionService::start(const SessionRequest& request) {
    if (auto valid = LongFormPlanner::validate_request(request.notes, {request.language, request.target_minutes}); !valid) {
        return valid.error();
    }
    if (request.level != "school" && request.level != "undergraduate" && request.level != "postgraduate") {
        return Error{ErrorCode::InvalidArgument, "level must be school, undergraduate or postgraduate"};
    }
    const Voice* chosen = VoiceLibrary::resolve(request.voice, request.language);
    if (chosen == nullptr) {
        return Error{ErrorCode::InvalidArgument,
                     request.voice.empty() ? "there is no voice for language '" + request.language + "'"
                                           : "voice '" + request.voice + "' does not exist or does not speak '" +
                                                 request.language + "'"};
    }
    const std::string id = util::new_session_id();
    storage::NewSession row;
    row.id = id;
    row.language = request.language;
    row.level = request.level;
    row.voice = std::string(chosen->id);
    row.notes = request.notes;
    row.target_minutes = request.target_minutes;
    if (auto created = sessions_->create_session(row); !created) return created.error();
    auto submitted = pool_.submit(id, [this, id](std::stop_token token) { run(id, token); });
    if (!submitted) {
        (void)sessions_->remove_session(id);
        return submitted.error();
    }
    return id;
}

Result<void> SessionService::cancel(const std::string& id) {
    auto record = sessions_->get_session(id);
    if (!record) return record.error();
    if (record->status != storage::SessionStatus::Planning && record->status != storage::SessionStatus::Running) {
        return Error{ErrorCode::Conflict, "the session has already finished"};
    }
    if (!pool_.cancel(id)) return Error{ErrorCode::Conflict, "the session has already finished"};
    return ok();
}

Result<void> SessionService::resume(const std::string& id) {
    if (auto reopened = sessions_->reopen_session(id); !reopened) return reopened.error();
    auto submitted = pool_.submit(id, [this, id](std::stop_token token) { run(id, token); });
    if (!submitted) {
        (void)sessions_->finish_session(id, storage::SessionStatus::Failed, submitted.error());
        return submitted.error();
    }
    return ok();
}

Result<void> SessionService::set_playing_part(const std::string& id, int index) {
    if (auto set = sessions_->set_playing_part(id, index); !set) return set;
    wake_.notify_all();
    return ok();
}

Result<int> SessionService::recover() { return sessions_->fail_interrupted_sessions(); }

void SessionService::finish_with(const std::string& id, const Error& error) {
    if (error.code == ErrorCode::Cancelled) {
        (void)sessions_->finish_session(id, storage::SessionStatus::Cancelled, std::nullopt);
    } else {
        (void)sessions_->finish_session(id, storage::SessionStatus::Failed, error);
    }
}

// Sleeps up to `how_long`, waking early when the listener moves or the job is stopped. false = stopped.
bool SessionService::wait_for(std::chrono::milliseconds how_long, std::stop_token token) {
    std::unique_lock lock(wake_mutex_);
    wake_.wait_for(lock, token, how_long, [] { return false; });
    return !token.stop_requested();
}

Result<void> SessionService::wait_for_lesson(const std::string& lesson_id, std::stop_token token) {
    bool asked_to_stop = false;
    while (true) {
        auto lesson = lessons_->get(lesson_id);
        if (!lesson) return lesson.error();
        if (lesson->status == storage::LessonStatus::Completed) {
            return asked_to_stop ? Result<void>(Error{ErrorCode::Cancelled, "cancelled"}) : Result<void>(ok());
        }
        if (lesson->status == storage::LessonStatus::Failed) {
            return Error{error_code_from(lesson->error_code), lesson->error_message};
        }
        if (lesson->status == storage::LessonStatus::Cancelled) return Error{ErrorCode::Cancelled, "the part's lesson was cancelled"};
        if (token.stop_requested() && !asked_to_stop) {
            asked_to_stop = true;
            (void)lesson_service_->cancel(lesson_id);  // it will end as "cancelled"; keep polling until it does
        }
        std::unique_lock lock(wake_mutex_);
        wake_.wait_for(lock, options_.poll, [] { return false; });
    }
}

Result<void> SessionService::write_part(const std::string& id, const storage::SessionRecord& session, const std::string& notes,
                                        const LongFormPlan& plan, std::size_t index, std::stop_token token) {
    const int part = static_cast<int>(index);
    auto delay = options_.retry_delay;
    Error last{ErrorCode::Internal, "the part could not be written"};
    for (int attempt = 1; attempt <= std::max(options_.part_attempts, 1); ++attempt) {
        if (token.stop_requested()) return Error{ErrorCode::Cancelled, "cancelled"};
        LessonRequest request;
        request.notes = notes;
        request.language = session.language;
        request.level = session.level;
        request.voice = session.voice;
        request.part_brief = build_part_brief(plan, index);
        auto lesson_id = lesson_service_->start(request);
        if (lesson_id) {
            if (auto recorded = sessions_->set_part(id, part, storage::PartStatus::Generating, *lesson_id); !recorded) {
                (void)lesson_service_->cancel(*lesson_id);
                return recorded.error();
            }
            auto done = wait_for_lesson(*lesson_id, token);
            if (done) return ok();
            if (done.error().code == ErrorCode::Cancelled) return done;
            last = done.error();
            (void)lessons_->remove(*lesson_id);  // do not leave a failed attempt in the library
        } else {
            last = lesson_id.error();
        }
        if (!worth_retrying(last.code) || attempt == std::max(options_.part_attempts, 1)) break;
        if (!wait_for(delay, token)) return Error{ErrorCode::Cancelled, "cancelled"};
        delay *= 2;
    }
    return last;
}

void SessionService::run(const std::string& id, std::stop_token token) {
    if (token.stop_requested()) {
        finish_with(id, Error{ErrorCode::Cancelled, "cancelled"});
        return;
    }
    auto session = sessions_->get_session(id);
    auto notes = sessions_->session_notes(id);
    if (!session || !notes) {
        finish_with(id, session ? notes.error() : session.error());
        return;
    }

    // 1. The outline (skipped when resuming a session that already has one).
    if (session->parts.empty()) {
        auto planned = planner_.plan(*notes, {session->language, session->target_minutes}, token);
        if (!planned) {
            finish_with(id, planned.error());
            return;
        }
        if (auto saved = sessions_->save_plan(id, planned->plan); !saved) {
            finish_with(id, saved.error());
            return;
        }
    }
    auto loaded = sessions_->get_session(id);
    if (!loaded) {
        finish_with(id, loaded.error());
        return;
    }
    LongFormPlan plan;
    plan.title = loaded->title;
    plan.language = loaded->language;
    for (const auto& p : loaded->parts) plan.parts.push_back({p.title, p.focus, p.minutes});

    // 2. The parts, in order, each only when the listener is close enough to need it.
    for (std::size_t i = 0; i < plan.parts.size(); ++i) {
        if (loaded->parts[i].status == storage::PartStatus::Ready) continue;
        while (true) {
            if (token.stop_requested()) {
                finish_with(id, Error{ErrorCode::Cancelled, "cancelled"});
                return;
            }
            auto now = sessions_->get_session(id);
            if (!now) {
                finish_with(id, now.error());
                return;
            }
            if (static_cast<long long>(i) <= static_cast<long long>(now->playing_part) + options_.lookahead) break;
            (void)wait_for(std::chrono::seconds(1), token);
        }
        auto written = write_part(id, *loaded, *notes, plan, i, token);
        if (!written) {
            auto fresh = sessions_->get_session(id);  // keep the link to the failed lesson so deleting the session removes it
            (void)sessions_->set_part(id, static_cast<int>(i), storage::PartStatus::Failed, fresh ? fresh->parts[i].lesson_id : std::string());
            Error why = written.error();
            if (why.code != ErrorCode::Cancelled) why.message = "part " + std::to_string(i + 1) + " could not be written: " + why.message;
            finish_with(id, why);
            return;
        }
        auto lesson_of_part = sessions_->get_session(id);  // write_part recorded the lesson id
        const std::string lesson_id = lesson_of_part ? lesson_of_part->parts[i].lesson_id : std::string();
        (void)sessions_->set_part(id, static_cast<int>(i), storage::PartStatus::Ready, lesson_id);
    }
    (void)sessions_->finish_session(id, storage::SessionStatus::Completed, std::nullopt);
}

}  // namespace podclass::services
