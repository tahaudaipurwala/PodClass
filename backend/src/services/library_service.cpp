#include "services/library_service.hpp"

#include <algorithm>

namespace podclass::services {

LibraryService::LibraryService(std::shared_ptr<storage::ILessonRepository> lessons,
                               std::shared_ptr<storage::ITutorRepository> tutor,
                               std::shared_ptr<storage::IPodcastRepository> podcasts,
                               std::shared_ptr<storage::ISessionRepository> sessions,
                               std::shared_ptr<storage::IAudioUsage> usage, std::shared_ptr<storage::AudioStore> audio)
    : lessons_(std::move(lessons)),
      tutor_(std::move(tutor)),
      podcasts_(std::move(podcasts)),
      sessions_(std::move(sessions)),
      usage_(std::move(usage)),
      audio_(std::move(audio)) {}

Result<DeleteReport> LibraryService::collect_garbage(std::vector<std::string> hashes) {
    hashes.erase(std::remove_if(hashes.begin(), hashes.end(), [](const std::string& h) { return h.empty(); }),
                 hashes.end());
    std::sort(hashes.begin(), hashes.end());
    hashes.erase(std::unique(hashes.begin(), hashes.end()), hashes.end());
    DeleteReport report;
    for (const auto& hash : hashes) {
        auto used = usage_->audio_in_use(hash);
        if (!used) return used.error();
        if (*used) {
            ++report.files_kept;
            continue;
        }
        auto removed = audio_->remove(hash, ".wav");
        if (!removed) return removed.error();
        if (*removed) ++report.files_removed;
    }
    return report;
}

Result<std::vector<std::string>> LibraryService::lesson_hashes_if_idle(const std::string& id) {
    auto record = lessons_->get(id);
    if (!record) return record.error();
    if (record->status == storage::LessonStatus::Generating) {
        return Error{ErrorCode::Conflict, "the lesson is still being made; cancel it first"};
    }
    auto turns = tutor_->turns(id);
    if (!turns) return turns.error();
    std::vector<std::string> hashes;
    for (const auto& s : record->segments) hashes.push_back(s.audio_hash);
    for (const auto& t : *turns) {
        if (t.status == storage::TurnStatus::Pending) {
            return Error{ErrorCode::Conflict, "an answer is still being prepared; try again in a moment"};
        }
        hashes.push_back(t.audio_hash);
    }
    return hashes;
}

Result<DeleteReport> LibraryService::delete_lesson(const std::string& id) {
    const std::lock_guard lock(mutex_);
    auto owner = sessions_->session_of_lesson(id);
    if (!owner) return owner.error();
    if (owner->has_value()) {
        return Error{ErrorCode::Conflict, "this lesson is a part of a long session; delete the session instead"};
    }
    auto hashes = lesson_hashes_if_idle(id);
    if (!hashes) return hashes.error();
    if (auto removed = lessons_->remove(id); !removed) return removed.error();
    return collect_garbage(std::move(*hashes));
}

Result<DeleteReport> LibraryService::delete_session(const std::string& id) {
    const std::lock_guard lock(mutex_);
    auto record = sessions_->get_session(id);
    if (!record) return record.error();
    if (record->status == storage::SessionStatus::Planning || record->status == storage::SessionStatus::Running) {
        return Error{ErrorCode::Conflict, "the session is still being written; cancel it first"};
    }
    // Check every part first, so a busy lesson refuses the whole delete before anything is removed.
    std::vector<std::string> hashes;
    std::vector<std::string> lesson_ids;
    for (const auto& part : record->parts) {
        if (part.lesson_id.empty()) continue;
        auto got = lesson_hashes_if_idle(part.lesson_id);
        if (!got) {
            if (got.error().code == ErrorCode::NotFound) continue;  // the part's lesson is already gone
            return got.error();
        }
        hashes.insert(hashes.end(), got->begin(), got->end());
        lesson_ids.push_back(part.lesson_id);
    }
    if (auto removed = sessions_->remove_session(id); !removed) return removed.error();
    for (const auto& lesson_id : lesson_ids) {
        if (auto removed = lessons_->remove(lesson_id); !removed && removed.error().code != ErrorCode::NotFound) {
            return removed.error();
        }
    }
    return collect_garbage(std::move(hashes));
}

Result<DeleteReport> LibraryService::delete_podcast(const std::string& id) {
    const std::lock_guard lock(mutex_);
    auto record = podcasts_->get_podcast(id);
    if (!record) return record.error();
    if (record->status == storage::PodcastStatus::Generating) {
        return Error{ErrorCode::Conflict, "the podcast is still being written; cancel it first"};
    }
    if (record->render == storage::RenderStatus::Rendering) {
        return Error{ErrorCode::Conflict, "the podcast is being voiced; cancel that first"};
    }
    std::vector<std::string> hashes;
    for (const auto& a : record->audio) hashes.push_back(a.hash);
    hashes.push_back(record->episode_hash);
    if (auto removed = podcasts_->remove_podcast(id); !removed) return removed.error();
    return collect_garbage(std::move(hashes));
}

}  // namespace podclass::services
