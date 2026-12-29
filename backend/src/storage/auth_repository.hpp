// auth_repository.hpp - accounts and sign-in sessions.
#pragma once

#include <cstdint>
#include <optional>
#include <string>

#include "domain/result.hpp"

namespace podclass::storage {

struct User {
    std::string id;  // "usr_" + 16 hex
    std::string username;
    std::string email;  // lower-cased; empty for accounts made before email existed
    std::string salt_hex;
    std::string hash_hex;
    int iterations = 0;
    std::int64_t created_at = 0;
};

class IAuthRepository {
public:
    virtual ~IAuthRepository() = default;
    virtual Result<int> count_users() = 0;
    // Conflict when the username (case-insensitive) is taken.
    virtual Result<void> create_user(const User& user) = 0;
    virtual Result<std::optional<User>> find_user(const std::string& username) = 0;
    virtual Result<std::optional<User>> find_user_by_id(const std::string& id) = 0;
    // Sign-in name: matches the username, or the email address (both case-insensitive).
    virtual Result<std::optional<User>> find_user_by_login(const std::string& login) = 0;
    virtual Result<std::optional<User>> find_user_by_email(const std::string& email) = 0;
    // One-time "forgot password" tokens; only the SHA-256 of a token is stored. A newer request replaces older ones.
    virtual Result<void> put_reset(const std::string& token_hash, const std::string& user_id, std::int64_t expires_at) = 0;
    // The user id if the token exists and has not expired; the token is deleted either way (it works once).
    virtual Result<std::optional<std::string>> take_reset(const std::string& token_hash, std::int64_t now) = 0;
    // Only the SHA-256 of the token is stored.
    virtual Result<void> put_session(const std::string& token_hash, const std::string& user_id, std::int64_t created_at,
                                     std::int64_t expires_at) = 0;
    // The user id when the session exists and has not expired.
    virtual Result<std::optional<std::string>> session_user(const std::string& token_hash, std::int64_t now) = 0;
    virtual Result<void> delete_session(const std::string& token_hash) = 0;
    virtual Result<void> purge_expired(std::int64_t now) = 0;
    // New password (fresh salt and hash) for an existing account.
    virtual Result<void> update_password(const std::string& user_id, const std::string& salt_hex, const std::string& hash_hex,
                                         int iterations) = 0;
    // Ends every session of this person except the one whose token hash is `keep_token_hash` (empty: end them all).
    virtual Result<void> delete_sessions_of_user(const std::string& user_id, const std::string& keep_token_hash) = 0;
    // Sessions of this person that have not expired (devices and browsers currently signed in).
    virtual Result<int> count_sessions(const std::string& user_id, std::int64_t now) = 0;
};

}  // namespace podclass::storage
