#include "services/auth_service.hpp"

#include <algorithm>
#include <cctype>

#include "domain/error.hpp"
#include "util/crypto.hpp"
#include "util/ids.hpp"

namespace podclass::services {
namespace {

std::string lower(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return s;
}

bool valid_username(const std::string& u) {
    if (u.size() < 3 || u.size() > 40) return false;
    return std::all_of(u.begin(), u.end(), [](unsigned char c) { return std::isalnum(c) != 0 || c == '_' || c == '.' || c == '-' || c == '@'; });
}

}  // namespace

AuthService::AuthService(std::shared_ptr<storage::IAuthRepository> repo, std::function<std::int64_t()> now, AuthOptions options)
    : repo_(std::move(repo)), now_(std::move(now)), options_(std::move(options)) {}

Result<SignedIn> AuthService::start_session(const storage::User& user) {
    const auto now = now_();
    const auto token = util::secure_random_hex(32);
    const auto max_age = options_.session_days * 86400;
    if (auto put = repo_->put_session(util::sha256_text_hex(token), user.id, now, now + max_age); !put) return put.error();
    (void)repo_->purge_expired(now);
    return SignedIn{user.id, user.username, token, max_age};
}

Result<SignedIn> AuthService::register_user(const std::string& username, const std::string& password, const std::string& invite_code) {
    if (!valid_username(username)) {
        return Error{ErrorCode::InvalidArgument, "the username must be 3 to 40 characters: letters, digits, _ . - @"};
    }
    if (password.size() < 10 || password.size() > 200) {
        return Error{ErrorCode::InvalidArgument, "the password must be 10 to 200 characters"};
    }
    if (lower(password) == lower(username)) {
        return Error{ErrorCode::InvalidArgument, "the password must not be the username"};
    }
    const auto count = repo_->count_users();
    if (!count) return count.error();
    if (!options_.invite_code.empty()) {
        if (!util::constant_time_equals(invite_code, options_.invite_code)) {
            return Error{ErrorCode::Unauthorized, "that invite code is not right"};
        }
    } else if (*count > 0) {
        return Error{ErrorCode::Unauthorized, "registration is closed: ask the owner of this server for an invite code"};
    }
    storage::User user;
    user.id = "usr_" + util::secure_random_hex(8);
    user.username = username;
    user.salt_hex = util::secure_random_hex(16);
    user.iterations = options_.iterations;
    user.hash_hex = util::pbkdf2_sha256_hex(password, user.salt_hex, user.iterations);
    user.created_at = now_();
    if (auto created = repo_->create_user(user); !created) return created.error();
    return start_session(user);
}

Result<SignedIn> AuthService::login(const std::string& username, const std::string& password) {
    const auto key = lower(username);
    const auto now = now_();
    {
        const std::lock_guard lock(mutex_);
        const auto it = failures_.find(key);
        if (it != failures_.end() && it->second.locked_until > now) {
            const auto minutes = (it->second.locked_until - now + 59) / 60;
            return Error{ErrorCode::RateLimited, "too many failed sign-ins; try again in " + std::to_string(minutes) + " minute(s)"};
        }
    }
    auto found = repo_->find_user(username);
    if (!found) return found.error();
    const bool known = found->has_value();
    // Unknown names do the same amount of hashing so response time does not reveal which usernames exist.
    const auto computed = known ? util::pbkdf2_sha256_hex(password, (*found)->salt_hex, (*found)->iterations)
                                : util::pbkdf2_sha256_hex(password, "00000000000000000000000000000000", options_.iterations);
    const bool ok = known && util::constant_time_equals(computed, (*found)->hash_hex);
    {
        const std::lock_guard lock(mutex_);
        auto& f = failures_[key];
        if (ok) {
            failures_.erase(key);
        } else if (++f.count >= options_.max_failures) {
            f.count = 0;
            f.locked_until = now + options_.lockout_seconds;
        }
        if (failures_.size() > 10'000) failures_.clear();  // a flood of made-up names must not grow memory without end
    }
    if (!ok) return Error{ErrorCode::Unauthorized, "wrong username or password"};
    return start_session(**found);
}

Result<void> AuthService::logout(const std::string& token) {
    if (token.empty()) return {};
    return repo_->delete_session(util::sha256_text_hex(token));
}

Result<void> AuthService::change_password(const std::string& token, const std::string& current_password,
                                          const std::string& new_password) {
    auto who = authenticate(token);
    if (!who) return who.error();
    if (!who->has_value()) return Error{ErrorCode::Unauthorized, "sign in first"};
    const auto& user = **who;
    if (new_password.size() < 10 || new_password.size() > 200) {
        return Error{ErrorCode::InvalidArgument, "the new password must be 10 to 200 characters"};
    }
    if (lower(new_password) == lower(user.username)) {
        return Error{ErrorCode::InvalidArgument, "the password must not be the username"};
    }
    const auto key = lower(user.username);
    const auto now = now_();
    {
        const std::lock_guard lock(mutex_);
        const auto it = failures_.find(key);
        if (it != failures_.end() && it->second.locked_until > now) {
            const auto minutes = (it->second.locked_until - now + 59) / 60;
            return Error{ErrorCode::RateLimited, "too many wrong passwords; try again in " + std::to_string(minutes) + " minute(s)"};
        }
    }
    const auto computed = util::pbkdf2_sha256_hex(current_password, user.salt_hex, user.iterations);
    const bool ok = util::constant_time_equals(computed, user.hash_hex);
    {
        const std::lock_guard lock(mutex_);
        auto& f = failures_[key];
        if (ok) {
            failures_.erase(key);
        } else if (++f.count >= options_.max_failures) {
            f.count = 0;
            f.locked_until = now + options_.lockout_seconds;
        }
    }
    if (!ok) return Error{ErrorCode::Unauthorized, "the current password is not right"};
    const auto salt = util::secure_random_hex(16);
    const auto hash = util::pbkdf2_sha256_hex(new_password, salt, options_.iterations);
    if (auto updated = repo_->update_password(user.id, salt, hash, options_.iterations); !updated) return updated.error();
    return repo_->delete_sessions_of_user(user.id, util::sha256_text_hex(token));
}

Result<void> AuthService::logout_everywhere(const std::string& token) {
    auto who = authenticate(token);
    if (!who) return who.error();
    if (!who->has_value()) return {};
    return repo_->delete_sessions_of_user((*who)->id, "");
}

Result<int> AuthService::active_sessions(const std::string& user_id) { return repo_->count_sessions(user_id, now_()); }

Result<std::optional<storage::User>> AuthService::authenticate(const std::string& token) {
    if (token.size() != 64) return std::optional<storage::User>{};
    auto id = repo_->session_user(util::sha256_text_hex(token), now_());
    if (!id) return id.error();
    if (!id->has_value()) return std::optional<storage::User>{};
    return repo_->find_user_by_id(**id);
}

}  // namespace podclass::services
