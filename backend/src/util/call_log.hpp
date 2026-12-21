// call_log.hpp - the last few calls this server made to a model or voice service, with how long each took.
// Shown on the Settings page so a slow lesson can be traced to the exact call. Never holds keys, prompts or text.
#pragma once

#include "util/atomic_file.hpp"

#include <chrono>
#include <cstdint>
#include <ctime>
#include <deque>
#include <filesystem>
#include <fstream>
#include <map>
#include <mutex>
#include <nlohmann/json.hpp>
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

// Requests Google counted today, per model. Google's free-tier day ends at midnight Pacific time; this uses a fixed
// UTC-8 for that (so it can be an hour off in summer). Kept in a small file so a restart does not forget the day.
struct DayUsage {
    int used = 0;      // successful requests today
    int limit = 0;     // the daily limit Google reported, 0 = not known
    bool exhausted = false;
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
        if (r.outcome == "ok") {
            roll_day();
            ++usage_[r.kind + "|" + r.target].used;
            save();
        }
        items_.push_back(std::move(r));
        while (items_.size() > 60) items_.pop_front();
    }
    // Google said this model's daily allowance is used up (limit = the number it named, or 0).
    void note_daily_limit(const std::string& kind, const std::string& target, int limit) {
        const std::lock_guard lock(mutex_);
        roll_day();
        auto& u = usage_[kind + "|" + target];
        u.exhausted = true;
        if (limit > 0) {
            u.limit = limit;
            if (u.used < limit) u.used = limit;
        }
        save();
    }
    // Today's usage, keyed "kind|model".
    [[nodiscard]] std::pair<std::string, std::map<std::string, DayUsage>> today() {
        const std::lock_guard lock(mutex_);
        roll_day();
        return {day_, usage_};
    }
    void persist_to(std::filesystem::path file) {
        const std::lock_guard lock(mutex_);
        file_ = std::move(file);
        try {
            std::ifstream in(file_);
            const auto j = nlohmann::json::parse(in, nullptr, false);
            if (j.is_object() && j.value("day", "") == day_key()) {
                day_ = j["day"].get<std::string>();
                for (const auto& [k, v] : j["usage"].items()) {
                    usage_[k] = {v.value("used", 0), v.value("limit", 0), v.value("exhausted", false)};
                }
            }
        } catch (...) {
        }
    }
    [[nodiscard]] std::vector<CallRecord> recent() const {
        const std::lock_guard lock(mutex_);
        return {items_.rbegin(), items_.rend()};  // newest first
    }

private:
    static std::string day_key() {
        const auto t = std::chrono::system_clock::now() - std::chrono::hours(8);
        const std::time_t tt = std::chrono::system_clock::to_time_t(t);
        std::tm tm{};
#ifdef _WIN32
        gmtime_s(&tm, &tt);
#else
        gmtime_r(&tt, &tm);
#endif
        char buf[16];
        std::strftime(buf, sizeof buf, "%Y-%m-%d", &tm);
        return buf;
    }
    void roll_day() {  // call with the mutex held
        const auto today = day_key();
        if (today != day_) {
            day_ = today;
            usage_.clear();
        }
    }
    void save() const {
        if (file_.empty()) return;
        try {
            nlohmann::json j{{"day", day_}, {"usage", nlohmann::json::object()}};
            for (const auto& [k, u] : usage_) j["usage"][k] = {{"used", u.used}, {"limit", u.limit}, {"exhausted", u.exhausted}};
            (void)write_file_atomically(file_, j.dump());
        } catch (...) {
        }
    }
    mutable std::mutex mutex_;
    std::deque<CallRecord> items_;
    std::string day_ = day_key();
    std::map<std::string, DayUsage> usage_;
    std::filesystem::path file_;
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
