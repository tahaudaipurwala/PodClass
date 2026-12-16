// crypto.hpp - the few cryptographic helpers sign-in needs, all from OpenSSL (never hand-written crypto).
#pragma once

#include <string>
#include <string_view>

namespace podclass::util {

// `bytes` of operating-system randomness, as lower-case hex (2 * bytes characters). Throws std::runtime_error if the
// system cannot supply randomness (the caller must not fall back to a weak source).
[[nodiscard]] std::string secure_random_hex(std::size_t bytes);

// PBKDF2-HMAC-SHA256 of the password with the hex salt; 32-byte result as hex.
[[nodiscard]] std::string pbkdf2_sha256_hex(std::string_view password, std::string_view salt_hex, int iterations);

// SHA-256 of text, as hex (used to store only a hash of a session token).
[[nodiscard]] std::string sha256_text_hex(std::string_view text);

// Comparison whose time does not depend on where the strings differ.
[[nodiscard]] bool constant_time_equals(std::string_view a, std::string_view b) noexcept;

}  // namespace podclass::util
