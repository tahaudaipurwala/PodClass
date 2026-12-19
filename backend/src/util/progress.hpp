// progress.hpp - what a running lesson is doing right now ("writing", "voicing part 2 of 6"), for the lesson page.
// In memory only: it is a status line, not history, so it is not part of the event stream.
#pragma once

#include <map>
#include <mutex>
#include <string>

namespace podclass::util {

class Progress {
public:
    static Progress& instance() {
        static Progress p;
        return p;
    }
    void set(const std::string& id, std::string text) {
        const std::lock_guard lock(mutex_);
        items_[id] = std::move(text);
    }
    void clear(const std::string& id) {
        const std::lock_guard lock(mutex_);
        items_.erase(id);
    }
    [[nodiscard]] std::string get(const std::string& id) const {
        const std::lock_guard lock(mutex_);
        const auto it = items_.find(id);
        return it == items_.end() ? std::string() : it->second;
    }

private:
    mutable std::mutex mutex_;
    std::map<std::string, std::string> items_;
};

}  // namespace podclass::util
