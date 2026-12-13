// library_service.hpp - deleting saved items completely (Module I).
//
//   delete_lesson(id):  refuse if still generating / an answer is pending
//                       -> read the audio hashes -> delete the rows (segments, tutor answers cascade)
//                       -> delete each audio file that NO other row still uses
//
// Audio files are shared by content hash, so "delete the audio" means "delete it if nobody else needs it".
#pragma once

#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "domain/result.hpp"
#include "storage/audio_store.hpp"
#include "storage/audio_usage.hpp"
#include "storage/lesson_repository.hpp"
#include "storage/podcast_repository.hpp"
#include "storage/session_repository.hpp"
#include "storage/tutor_repository.hpp"

namespace podclass::services {

struct DeleteReport {
    int files_removed = 0;  // audio files deleted from disk
    int files_kept = 0;     // still used by another lesson/podcast, so left alone
};

class LibraryService {
public:
    LibraryService(std::shared_ptr<storage::ILessonRepository> lessons, std::shared_ptr<storage::ITutorRepository> tutor,
                   std::shared_ptr<storage::IPodcastRepository> podcasts, std::shared_ptr<storage::ISessionRepository> sessions,
                   std::shared_ptr<storage::IAudioUsage> usage, std::shared_ptr<storage::AudioStore> audio);

    // NotFound, or Conflict while the lesson is generating, a tutor answer is pending, or the lesson is a part of a
    // session (delete the session instead).
    [[nodiscard]] Result<DeleteReport> delete_lesson(const std::string& id);
    // NotFound, or Conflict while the podcast is being written or voiced.
    [[nodiscard]] Result<DeleteReport> delete_podcast(const std::string& id);
    // NotFound, or Conflict while the session is still being planned or written (cancel it first). Removes the
    // session and every part lesson with its audio.
    [[nodiscard]] Result<DeleteReport> delete_session(const std::string& id);

private:
    Result<DeleteReport> collect_garbage(std::vector<std::string> hashes);
    // Reads a lesson's audio hashes and refuses if it is busy; shared by delete_lesson and delete_session.
    Result<std::vector<std::string>> lesson_hashes_if_idle(const std::string& id);

    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<storage::ITutorRepository> tutor_;
    std::shared_ptr<storage::IPodcastRepository> podcasts_;
    std::shared_ptr<storage::ISessionRepository> sessions_;
    std::shared_ptr<storage::IAudioUsage> usage_;
    std::shared_ptr<storage::AudioStore> audio_;
    std::mutex mutex_;  // one deletion at a time, so two deletes cannot both decide a shared file is theirs
};

}  // namespace podclass::services
