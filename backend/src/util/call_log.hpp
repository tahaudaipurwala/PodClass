// call_log.hpp - the last few calls this server made to a model or voice service, with how long each took.
// Shown on the Settings page so a slow lesson can be traced to the exact call. Never holds keys, prompts or text.
#pragma once

#include <chrono>
#include <cstdint>
#include <deque>
#include <mutex>
#include <string>
#include <vector>

namespace podclass::util {

struct CallRecord {
    std::int64_t at_ms = 0;  // unix time, milliseconds
    std::string kind;        // "language model", "voice", "listening"
    std::string target;      // model name
    std::string outcome;     // "ok", "HTTP 429", "timeout", ...
    std::int64_t took_ms = 0;
};

class CallLog {
public:
    static CallLog& instance() {
        static CallLog log;
        return log;
    }
    void record(std::string kind, std::string target, std::string outcome, std::int64_t took_ms) {
        CallRecord r;
        r.at_ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
        r.kind = std::move(kind);
        r.target = std::move(target);
        r.outcome = std::move(outcome);
        r.took_ms = took_ms;
        const std::lock_guard lock(mutex_);
        items_.push_back(std::move(r));
        while (items_.size() > 60) items_.pop_front();
    }
    [[nodiscard]] std::vector<CallRecord> recent() const {
        const std::lock_guard lock(mutex_);
        return {items_.rbegin(), items_.rend()};  // newest first
    }

private:
    mutable std::mutex mutex_;
    std::deque<CallRecord> items_;
};

// Times one call and records it when it goes out of scope.
class CallTimer {
public:
    CallTimer(std::string kind, std::string target)
        : kind_(std::move(kind)), target_(std::move(target)), start_(std::chrono::steady_clock::now()) {}
    void outcome(std::string o) { outcome_ = std::move(o); }
    ~CallTimer() {
        CallLog::instance().record(
            kind_, target_, outcome_,
            std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start_).count());
    }
    CallTimer(const CallTimer&) = delete;
    CallTimer& operator=(const CallTimer&) = delete;

private:
    std::string kind_, target_, outcome_ = "cancelled";
    std::chrono::steady_clock::time_point start_;
};

}  // namespace podclass::util
