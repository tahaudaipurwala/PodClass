#include "services/auth_service.hpp"

#include <algorithm>
#include <cctype>
#include <iostream>
#include <string_view>
#include <thread>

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
    // No '@' in a new username: a sign-in name with an '@' is then always an email address.
    return std::all_of(u.begin(), u.end(), [](unsigned char c) { return std::isalnum(c) != 0 || c == '_' || c == '.' || c == '-'; });
}

std::string trim(std::string s) {
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.front()))) s.erase(s.begin());
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back()))) s.pop_back();
    return s;
}

// One '@', something before it, a dot inside the domain, no spaces. Real proof is the email that gets sent.
bool valid_email(const std::string& e) {
    if (e.size() < 5 || e.size() > 254) return false;
    const auto at = e.find('@');
    if (at == std::string::npos || at == 0 || e.find('@', at + 1) != std::string::npos) return false;
    const auto domain = e.substr(at + 1);
    const auto dot = domain.find('.');
    if (dot == std::string::npos || dot == 0 || domain.back() == '.') return false;
    return std::all_of(e.begin(), e.end(), [](unsigned char c) { return std::isalnum(c) != 0 || std::string_view("._%+-@").find(static_cast<char>(c)) != std::string_view::npos; });
}

}  // namespace

AuthService::AuthService(std::shared_ptr<storage::IAuthRepository> repo, std::function<std::int64_t()> now, AuthOptions options,
                         std::shared_ptr<IMailer> mailer)
    : repo_(std::move(repo)), mailer_(std::move(mailer)), now_(std::move(now)), options_(std::move(options)) {}

Result<SignedIn> AuthService::start_session(const storage::User& user) {
    const auto now = now_();
    const auto token = util::secure_random_hex(32);
    const auto max_age = options_.session_days * 86400;
    if (auto put = repo_->put_session(util::sha256_text_hex(token), user.id, now, now + max_age); !put) return put.error();
    (void)repo_->purge_expired(now);
    return SignedIn{user.id, user.username, token, max_age};
}

Result<SignedIn> AuthService::register_user(const std::string& username, const std::string& password, const std::string& invite_code,
                                            const std::string& email_in) {
    if (!valid_username(username)) {
        return Error{ErrorCode::InvalidArgument, "the username must be 3 to 40 characters: letters, digits, _ . -"};
    }
    const auto email = lower(trim(email_in));
    if (!email.empty() && !valid_email(email)) {
        return Error{ErrorCode::InvalidArgument, "that does not look like an email address"};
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
    } else if (*count > 0 && !options_.open_registration) {
        return Error{ErrorCode::Unauthorized, "registration is closed: ask the owner of this server for an invite code"};
    }
    if (options_.max_users > 0 && *count >= options_.max_users) {
        return Error{ErrorCode::Unauthorized, "this server is not taking new accounts right now"};
    }
    storage::User user;
    user.id = "usr_" + util::secure_random_hex(8);
    user.username = username;
    user.email = email;
    user.salt_hex = util::secure_random_hex(16);
    user.iterations = options_.iterations;
    user.hash_hex = util::pbkdf2_sha256_hex(password, user.salt_hex, user.iterations);
    user.created_at = now_();
    if (auto created = repo_->create_user(user); !created) return created.error();
    return start_session(user);
}

Result<SignedIn> AuthService::login(const std::string& login_name, const std::string& password) {
    const auto key = lower(trim(login_name));
    const auto now = now_();
    {
        const std::lock_guard lock(mutex_);
        const auto it = failures_.find(key);
        if (it != failures_.end() && it->second.locked_until > now) {
            const auto minutes = (it->second.locked_until - now + 59) / 60;
            return Error{ErrorCode::RateLimited, "too many failed sign-ins; try again in " + std::to_string(minutes) + " minute(s)"};
        }
    }
    auto found = repo_->find_user_by_login(key);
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
    if (!ok) return Error{ErrorCode::Unauthorized, "wrong email, username or password"};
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

Result<void> AuthService::request_password_reset(const std::string& email_in) {
    const auto email = lower(trim(email_in));
    if (!valid_email(email)) return {};  // same answer as for an unknown address
    const auto now = now_();
    {
        // At most 3 requests per address per hour, counted whether or not the address has an account.
        const std::lock_guard lock(mutex_);
        auto& times = reset_requests_[email];
        std::erase_if(times, [now](std::int64_t t) { return t <= now - 3600; });
        if (times.size() >= 3) return Error{ErrorCode::RateLimited, "too many reset requests for that address; try again in an hour"};
        times.push_back(now);
        if (reset_requests_.size() > 10'000) reset_requests_.clear();
    }
    auto found = repo_->find_user_by_email(email);
    if (!found) return found.error();
    if (!found->has_value() || !mailer_) return {};
    const auto token = util::secure_random_hex(32);
    if (auto put = repo_->put_reset(util::sha256_text_hex(token), (*found)->id, now + options_.reset_minutes * 60); !put) return put.error();
    const auto base = options_.public_url.empty() ? std::string("http://localhost:5173") : options_.public_url;
    MailMessage mail;
    mail.to = email;
    mail.subject = "Reset your PodClass password";
    mail.text = "Hi " + (*found)->username + ",\n\nSomeone asked to reset the password of your PodClass account. "
                "Open this link to choose a new one (it works once and expires in " + std::to_string(options_.reset_minutes) +
                " minutes):\n\n" + base + "/#/reset?token=" + token +
                "\n\nIf this was not you, ignore this email: your password stays as it is.\n\n- PodClass";
    auto mailer = mailer_;
    auto deliver = [mailer, mail]() {
        if (const auto sent = mailer->send(mail); !sent) std::cerr << "Could not send the reset email: " << sent.error().message << '\n';
    };
    if (options_.async_mail) {
        std::thread(deliver).detach();
    } else {
        deliver();
    }
    return {};
}

Result<void> AuthService::reset_password(const std::string& token, const std::string& new_password) {
    const Error bad{ErrorCode::Unauthorized, "this reset link is not valid or has expired: ask for a new one"};
    if (token.size() != 64) return bad;
    if (new_password.size() < 10 || new_password.size() > 200) {
        return Error{ErrorCode::InvalidArgument, "the new password must be 10 to 200 characters"};
    }
    const auto hash = util::sha256_text_hex(token);
    const auto now = now_();
    auto id = repo_->take_reset(hash, now);
    if (!id) return id.error();
    if (!id->has_value()) return bad;
    auto user = repo_->find_user_by_id(**id);
    if (!user) return user.error();
    if (!user->has_value()) return bad;
    if (lower(new_password) == lower((*user)->username) || lower(new_password) == (*user)->email) {
        (void)repo_->put_reset(hash, (*user)->id, now + options_.reset_minutes * 60);  // the link stays usable for another try
        return Error{ErrorCode::InvalidArgument, "the password must not be the username or the email"};
    }
    const auto salt = util::secure_random_hex(16);
    const auto new_hash = util::pbkdf2_sha256_hex(new_password, salt, options_.iterations);
    if (auto updated = repo_->update_password((*user)->id, salt, new_hash, options_.iterations); !updated) return updated.error();
    {
        const std::lock_guard lock(mutex_);
        failures_.erase(lower((*user)->username));
        failures_.erase((*user)->email);
    }
    return repo_->delete_sessions_of_user((*user)->id, "");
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
