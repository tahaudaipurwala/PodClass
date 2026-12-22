#include "services/share_store.hpp"

#include <fstream>
#include <nlohmann/json.hpp>
#include <sstream>

#include "util/atomic_file.hpp"
#include "util/crypto.hpp"
#include "util/ids.hpp"

namespace podclass::services {

ShareStore::ShareStore(std::filesystem::path file) : file_(std::move(file)) {
    if (file_.empty()) return;
    std::ifstream in(file_, std::ios::binary);
    if (!in) return;
    std::stringstream text;
    text << in.rdbuf();
    const auto json = nlohmann::json::parse(text.str(), nullptr, false);
    if (!json.is_object() || !json.contains("shares") || !json["shares"].is_object()) return;
    for (const auto& [lesson, token] : json["shares"].items()) {
        if (token.is_string() && util::is_lesson_id(lesson) && is_token(token.get<std::string>()) &&
            token_by_lesson_.size() < kMaxShares) {
            token_by_lesson_[lesson] = token.get<std::string>();
            lesson_by_token_[token.get<std::string>()] = lesson;
        }
    }
}

bool ShareStore::is_token(const std::string& text) noexcept {
    if (text.size() != 4 + 32 || text.compare(0, 4, "shr_") != 0) return false;
    for (std::size_t i = 4; i < text.size(); ++i) {
        const char c = text[i];
        if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
    }
    return true;
}

bool ShareStore::save_locked() const {
    if (file_.empty()) return true;
    nlohmann::json shares = nlohmann::json::object();
    for (const auto& [lesson, token] : token_by_lesson_) shares[lesson] = token;
    // Private: the tokens are the secret.
    return util::write_file_atomically(file_, nlohmann::json{{"shares", shares}}.dump(), true);
}

std::string ShareStore::share(const std::string& lesson_id) {
    if (!util::is_lesson_id(lesson_id)) return {};
    const std::lock_guard lock(mutex_);
    if (const auto it = token_by_lesson_.find(lesson_id); it != token_by_lesson_.end()) return it->second;
    if (token_by_lesson_.size() >= kMaxShares) return {};
    const std::string token = "shr_" + util::secure_random_hex(16);
    token_by_lesson_[lesson_id] = token;
    lesson_by_token_[token] = lesson_id;
    if (!save_locked()) {
        token_by_lesson_.erase(lesson_id);
        lesson_by_token_.erase(token);
        return {};
    }
    return token;
}

std::optional<std::string> ShareStore::token_for(const std::string& lesson_id) const {
    const std::lock_guard lock(mutex_);
    const auto it = token_by_lesson_.find(lesson_id);
    if (it == token_by_lesson_.end()) return std::nullopt;
    return it->second;
}

std::optional<std::string> ShareStore::lesson_for(const std::string& token) const {
    if (!is_token(token)) return std::nullopt;
    const std::lock_guard lock(mutex_);
    const auto it = lesson_by_token_.find(token);
    if (it == lesson_by_token_.end()) return std::nullopt;
    return it->second;
}

ShareStore::Revoke ShareStore::revoke(const std::string& lesson_id) {
    const std::lock_guard lock(mutex_);
    const auto it = token_by_lesson_.find(lesson_id);
    if (it == token_by_lesson_.end()) return Revoke::NotShared;
    const auto token = it->second;
    token_by_lesson_.erase(it);
    lesson_by_token_.erase(token);
    if (!save_locked()) {
        token_by_lesson_[lesson_id] = token;
        lesson_by_token_[token] = lesson_id;
        return Revoke::SaveFailed;
    }
    return Revoke::Revoked;
}

}  // namespace podclass::services
