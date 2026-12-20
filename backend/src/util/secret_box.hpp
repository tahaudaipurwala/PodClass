// secret_box.hpp - encrypt a small secret (an API key) for storage on disk: AES-256-GCM from OpenSSL, a fresh random
// nonce every time, and the result as base64 text. A changed byte makes opening fail instead of returning garbage.
#pragma once

#include <optional>
#include <string>
#include <string_view>

namespace podclass::util {

// Any passphrase or random text; the 32-byte key is its SHA-256.
[[nodiscard]] std::string seal_secret(std::string_view plaintext, std::string_view passphrase);
// nullopt when the text is damaged or the passphrase is not the one used to seal it.
[[nodiscard]] std::optional<std::string> open_secret(std::string_view sealed, std::string_view passphrase);

}  // namespace podclass::util
