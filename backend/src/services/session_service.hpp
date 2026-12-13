// session_service.hpp - long-form listening (Module H): write and voice a session part by part, ahead of playback.
//
//   POST -> start() -> row "planning" -> [driver] notes -> outline (LongFormPlanner) -> parts saved
//        -> for each part, in order, when it is within `lookahead` parts of where the listener is:
//             brief -> LessonService (the part's lesson: write + voice) -> part "ready"
//        -> "completed"
//
// "Generate part n+1 while part n plays" means: the listener's position (set_playing_part) opens the gate. With
// lookahead 1, parts 0 and 1 are written at once; part 2 waits until the listener reaches part 1, and so on.
// That keeps the first sound quick, the model calls few (nothing is written for parts nobody reaches) and the
// free-tier rate limits calm.
#pragma once

#include <condition_variable>
#include <chrono>
#include <memory>
#include <mutex>
#include <string>

#include "domain/result.hpp"
#include "jobs/job_pool.hpp"
#include "services/lesson_service.hpp"
#include "services/longform_planner.hpp"
#include "storage/lesson_repository.hpp"
#include "storage/session_repository.hpp"

namespace podclass::services {

struct SessionRequest {
    std::string notes;
    std::string language = "en";
    std::string level = "undergraduate";
    std::string voice;
    int target_minutes = 20;
};

struct SessionServiceOptions {
    std::size_t workers = 2;       // sessions driven at once
    std::size_t max_queued = 4;    // waiting sessions before "busy"
    int lookahead = 1;             // how many parts beyond the listener's part may be written
    std::chrono::milliseconds poll{250};          // how often a running part lesson is checked
    int part_attempts = 3;                         // tries per part for rate-limit / provider / timeout failures
    std::chrono::milliseconds retry_delay{5000};   // first wait before a retry; doubles each time
};

// The text handed to a part's lesson: which part it is, what it covers, what comes before and after.
[[nodiscard]] std::string build_part_brief(const LongFormPlan& plan, std::size_t index);

class SessionService {
public:
    SessionService(std::shared_ptr<storage::ISessionRepository> sessions, std::shared_ptr<storage::ILessonRepository> lessons,
                   std::shared_ptr<LessonService> lesson_service, std::shared_ptr<providers::ILLMProvider> llm,
                   SessionServiceOptions options = {});
    ~SessionService();

    // Validates, stores a "planning" row, queues the driver, returns the session id.
    // InvalidArgument (nothing stored), RateLimited (queue full; row removed again).
    [[nodiscard]] Result<std::string> start(const SessionRequest& request);
    // Planning/Running -> cancelled (the part being written is cancelled too). NotFound / Conflict.
    [[nodiscard]] Result<void> cancel(const std::string& id);
    // Failed/Cancelled session with an outline: writes the parts that are not ready. NotFound / Conflict / RateLimited.
    [[nodiscard]] Result<void> resume(const std::string& id);
    // The listener moved to part `index` (clamps); may open the gate for the next part.
    [[nodiscard]] Result<void> set_playing_part(const std::string& id, int index);
    // Startup: sessions left running by a crash become failed("interrupted"); they can be resumed.
    [[nodiscard]] Result<int> recover();
    void shutdown();

private:
    void run(const std::string& id, std::stop_token token);
    // Writes one part's lesson. Ok = ready. Error = why not (Cancelled when stopped).
    Result<void> write_part(const std::string& id, const storage::SessionRecord& session, const std::string& notes,
                            const LongFormPlan& plan, std::size_t index, std::stop_token token);
    Result<void> wait_for_lesson(const std::string& lesson_id, std::stop_token token);
    bool wait_for(std::chrono::milliseconds how_long, std::stop_token token);
    void finish_with(const std::string& id, const Error& error);

    std::shared_ptr<storage::ISessionRepository> sessions_;
    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<LessonService> lesson_service_;
    LongFormPlanner planner_;
    SessionServiceOptions options_;
    std::mutex wake_mutex_;
    std::condition_variable_any wake_;
    jobs::JobPool pool_;  // declared last: destroyed (and joined) first
};

}  // namespace podclass::services
