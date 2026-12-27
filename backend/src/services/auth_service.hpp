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

#include "domain/result.hpp"
#include "storage/auth_repository.hpp"

namespace podclass::services {

struct AuthOptions {
    int iterations = 600'000;
    int session_days = 14;
    std::string invite_code;  // empty: only the first account may register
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
    AuthService(std::shared_ptr<storage::IAuthRepository> repo, std::function<std::int64_t()> now, AuthOptions options = {});

    [[nodiscard]] Result<SignedIn> register_user(const std::string& username, const std::string& password,
                                                 const std::string& invite_code);
    [[nodiscard]] Result<SignedIn> login(const std::string& username, const std::string& password);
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
    std::function<std::int64_t()> now_;
    AuthOptions options_;
    std::mutex mutex_;
    struct Failures {
        int count = 0;
        std::int64_t locked_until = 0;
    };
    std::map<std::string, Failures> failures_;  // by lower-cased username
};

}  // namespace podclass::services
