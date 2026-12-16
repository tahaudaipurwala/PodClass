#include "util/crypto.hpp"

#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/rand.h>

#include <stdexcept>
#include <vector>

namespace podclass::util {
namespace {

std::string to_hex(const unsigned char* data, std::size_t n) {
    static constexpr char kHex[] = "0123456789abcdef";
    std::string out;
    out.reserve(n * 2);
    for (std::size_t i = 0; i < n; ++i) {
        out.push_back(kHex[data[i] >> 4U]);
        out.push_back(kHex[data[i] & 0xFU]);
    }
    return out;
}

}  // namespace

std::string secure_random_hex(std::size_t bytes) {
    std::vector<unsigned char> buffer(bytes);
    if (RAND_bytes(buffer.data(), static_cast<int>(buffer.size())) != 1) {
        throw std::runtime_error("the system could not supply secure random bytes");
    }
    return to_hex(buffer.data(), buffer.size());
}

std::string pbkdf2_sha256_hex(std::string_view password, std::string_view salt_hex, int iterations) {
    unsigned char out[32];
    if (PKCS5_PBKDF2_HMAC(password.data(), static_cast<int>(password.size()),
                          reinterpret_cast<const unsigned char*>(salt_hex.data()), static_cast<int>(salt_hex.size()),
                          iterations, EVP_sha256(), static_cast<int>(sizeof out), out) != 1) {
        throw std::runtime_error("password hashing failed");
    }
    return to_hex(out, sizeof out);
}

std::string sha256_text_hex(std::string_view text) {
    unsigned char out[EVP_MAX_MD_SIZE];
    unsigned int len = 0;
    if (EVP_Digest(text.data(), text.size(), out, &len, EVP_sha256(), nullptr) != 1) {
        throw std::runtime_error("hashing failed");
    }
    return to_hex(out, len);
}

bool constant_time_equals(std::string_view a, std::string_view b) noexcept {
    return a.size() == b.size() && CRYPTO_memcmp(a.data(), b.data(), a.size()) == 0;
}

}  // namespace podclass::util
