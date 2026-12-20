// job_pool.hpp - a fixed set of worker threads with a bounded queue.
//
// Lesson generation takes seconds to minutes and uses a rate-limited LLM, so
// the server never starts a thread per request: it queues work, runs at most
// `workers` jobs at once, and answers "busy" when the queue is full (OWASP
// LLM10 unbounded consumption). Each job gets a stop_token so it can be
// cancelled whether it is waiting or running.
#pragma once

#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <deque>
#include <functional>
#include <map>
#include <mutex>
#include <set>
#include <stop_token>
#include <string>
#include <thread>
#include <vector>

#include "domain/result.hpp"

namespace podclass::jobs {

class JobPool {
public:
    using Work = std::function<void(std::stop_token)>;

    // `job_limit` (0 = none): a running job still going after that long is asked to stop (its token fires), so one
    // stuck call can never hold a worker, and everything queued behind it, forever.
    JobPool(std::size_t workers, std::size_t max_queued, std::chrono::seconds job_limit = std::chrono::seconds(0));
    ~JobPool();  // shutdown()

    JobPool(const JobPool&) = delete;
    JobPool& operator=(const JobPool&) = delete;

    // `key` identifies the job for cancel() (the lesson id).
    // RateLimited: queue full. Conflict: key already queued/running.
    // Cancelled: the pool is shutting down.
    [[nodiscard]] Result<void> submit(const std::string& key, Work work);

    // Requests stop for a queued or running job. False if the key is unknown
    // (never submitted, or already finished).
    bool cancel(const std::string& key);

    // True if the job with this key was stopped because it ran past the limit (not by a person).
    [[nodiscard]] bool timed_out(const std::string& key) const;

    // Stops accepting work, requests stop on everything, lets each queued job
    // run once (it sees its token already stopped and can record "cancelled"),
    // then joins the threads. Idempotent.
    void shutdown();

    [[nodiscard]] std::size_t queued() const;
    [[nodiscard]] std::size_t running() const;

private:
    struct Item {
        std::string key;
        Work work;
        std::stop_source stop;
    };
    void worker_loop();
    void watchdog_loop();

    mutable std::mutex mutex_;
    std::condition_variable wake_;
    std::condition_variable watch_;  // the watchdog sleeps on its own variable so it never steals a worker's wake-up
    std::deque<Item> queue_;
    std::map<std::string, std::stop_source> live_;  // queued + running
    std::size_t running_ = 0;
    std::size_t max_queued_;
    bool closed_ = false;
    std::vector<std::thread> threads_;
    std::chrono::seconds job_limit_;
    std::map<std::string, std::chrono::steady_clock::time_point> started_;  // running jobs
    std::set<std::string> expired_;
    std::thread watchdog_;
};

}  // namespace podclass::jobs
