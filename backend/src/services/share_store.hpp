// share_store.hpp - read-only links to lessons.
//
// A link is a secret random token ("shr_" + 32 hex digits, 128 bits). Whoever holds it can read ONE lesson's text and
// listen to its audio, nothing else, and the owner can stop sharing at any time. Kept in one small JSON file that is
// replaced atomically, so a crash never leaves it half written.
#pragma once

#include <filesystem>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>

namespace podclass::services {

class ShareStore {
public:
    static constexpr std::size_t kMaxShares = 1000;

    // An empty path keeps everything in memory (tests).
    explicit ShareStore(std::filesystem::path file = {});

    // The lesson's token; makes one if the lesson is not shared yet. Empty string if the limit is reached or the
    // file cannot be written (then nothing is shared).
    [[nodiscard]] std::string share(const std::string& lesson_id);
    [[nodiscard]] std::optional<std::string> token_for(const std::string& lesson_id) const;
    [[nodiscard]] std::optional<std::string> lesson_for(const std::string& token) const;
    enum class Revoke { NotShared, Revoked, SaveFailed };
    // SaveFailed: the link is KEPT (and still works) because turning it off could not be written down, so the
    // caller must say so instead of claiming it is off.
    [[nodiscard]] Revoke revoke(const std::string& lesson_id);

    [[nodiscard]] static bool is_token(const std::string& text) noexcept;

private:
    bool save_locked() const;

    std::filesystem::path file_;
    mutable std::mutex mutex_;
    std::unordered_map<std::string, std::string> token_by_lesson_;
    std::unordered_map<std::string, std::string> lesson_by_token_;
};

}  // namespace podclass::services
