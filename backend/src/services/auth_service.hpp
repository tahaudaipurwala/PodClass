// auth_service.hpp - accounts, sign-in and session checks.
//
// Passwords: PBKDF2-HMAC-SHA256, a random salt per account, 600,000 rounds (OWASP's 2023 figure for this function).
// Sessions: a 256-bit random token; only its SHA-256 is stored, so a stolen database cannot be used to sign in.
// Failed sign-ins lock a username for a while, whether or not the account exists.
// This is access control for one PodClass server. It does NOT separate one person's lessons from another's.
#pragma once

#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

#include "domain/result.hpp"
#include "services/mailer.hpp"
#include "storage/auth_repository.hpp"

namespace podclass::services {

struct AuthOptions {
    int iterations = 600'000;
    int session_days = 14;
    std::string invite_code;  // set: needed to register. Empty: only the first account may register, unless open_registration
    bool open_registration = false;  // PODCLASS_OPEN_SIGNUP: anyone may register (still needs the invite code if one is set)
    int max_users = 0;               // refuse new accounts once this many exist (0 = no limit)
    int reset_minutes = 60;          // how long a "forgot password" link works
    std::string public_url;          // the address people open (used in the link of the reset email)
    bool async_mail = true;          // send the email on another thread so the answer does not reveal whether the account exists
    int max_failures = 5;
    int lockout_seconds = 300;
};

struct SignedIn {
    std::string user_id;
    std::string username;
    std::string token;  // give to the browser once; never stored in clear
    int max_age_seconds = 0;
};

class AuthService {
public:
    AuthService(std::shared_ptr<storage::IAuthRepository> repo, std::function<std::int64_t()> now, AuthOptions options = {},
                std::shared_ptr<IMailer> mailer = nullptr);

    // `email` is optional here (older callers have none); the web form always sends one.
    [[nodiscard]] Result<SignedIn> register_user(const std::string& username, const std::string& password,
                                                 const std::string& invite_code, const std::string& email = "");
    // `login` is the username or the email address.
    [[nodiscard]] Result<SignedIn> login(const std::string& login, const std::string& password);
    // "Forgot password": mails a one-time link to the account with this email. Answers the same whether or not the
    // address is known (so nobody can probe who has an account); limited to a few requests per address and per hour.
    [[nodiscard]] Result<void> request_password_reset(const std::string& email);
    // Sets a new password from the emailed token, ends every session of that person, and uses the token up.
    [[nodiscard]] Result<void> reset_password(const std::string& token, const std::string& new_password);
    [[nodiscard]] Result<void> logout(const std::string& token);
    // The signed-in user for this token, if the session is valid.
    [[nodiscard]] Result<std::optional<storage::User>> authenticate(const std::string& token);
    // Change the password of the person this session belongs to. Needs the current password (a stolen session alone is
    // not enough), is rate-limited like sign-in, and ends every OTHER session so a stolen device is signed out.
    [[nodiscard]] Result<void> change_password(const std::string& token, const std::string& current_password,
                                               const std::string& new_password);
    // Ends every session of this person, including this one ("sign out everywhere").
    [[nodiscard]] Result<void> logout_everywhere(const std::string& token);
    // Browsers and devices currently signed in as this person.
    [[nodiscard]] Result<int> active_sessions(const std::string& user_id);

private:
    Result<SignedIn> start_session(const storage::User& user);

    std::shared_ptr<storage::IAuthRepository> repo_;
    std::shared_ptr<IMailer> mailer_;
    std::function<std::int64_t()> now_;
    AuthOptions options_;
    std::mutex mutex_;
    struct Failures {
        int count = 0;
        std::int64_t locked_until = 0;
    };
    std::map<std::string, Failures> failures_;  // by lower-cased username or email
    std::map<std::string, std::vector<std::int64_t>> reset_requests_;  // by lower-cased email: when each request came
};

}  // namespace podclass::services
