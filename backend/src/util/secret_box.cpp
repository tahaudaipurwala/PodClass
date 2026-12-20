#include "util/secret_box.hpp"

#include <openssl/evp.h>
#include <openssl/rand.h>

#include <array>
#include <stdexcept>
#include <vector>

#include "util/base64.hpp"
#include "util/crypto.hpp"

namespace podclass::util {
namespace {

constexpr int kNonce = 12;
constexpr int kTag = 16;

std::array<unsigned char, 32> key_of(std::string_view passphrase) {
    const auto hex = sha256_text_hex(passphrase);
    std::array<unsigned char, 32> key{};
    for (std::size_t i = 0; i < 32; ++i) key[i] = static_cast<unsigned char>(std::stoi(hex.substr(i * 2, 2), nullptr, 16));
    return key;
}

}  // namespace

std::string seal_secret(std::string_view plaintext, std::string_view passphrase) {
    const auto key = key_of(passphrase);
    std::vector<unsigned char> out(kNonce + plaintext.size() + kTag);
    if (RAND_bytes(out.data(), kNonce) != 1) throw std::runtime_error("no secure randomness");
    EVP_CIPHER_CTX* ctx = EVP_CIPHER_CTX_new();
    int len = 0;
    bool ok = ctx != nullptr && EVP_EncryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, key.data(), out.data()) == 1 &&
              EVP_EncryptUpdate(ctx, out.data() + kNonce, &len, reinterpret_cast<const unsigned char*>(plaintext.data()),
                                static_cast<int>(plaintext.size())) == 1;
    int total = len;
    ok = ok && EVP_EncryptFinal_ex(ctx, out.data() + kNonce + total, &len) == 1;
    total += len;
    ok = ok && EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_GET_TAG, kTag, out.data() + kNonce + total) == 1;
    if (ctx != nullptr) EVP_CIPHER_CTX_free(ctx);
    if (!ok) throw std::runtime_error("encryption failed");
    return base64_encode(std::string_view(reinterpret_cast<const char*>(out.data()), kNonce + static_cast<std::size_t>(total) + kTag));
}

std::optional<std::string> open_secret(std::string_view sealed, std::string_view passphrase) {
    std::string decoded;
    if (!base64_decode(sealed, decoded) || decoded.size() < static_cast<std::size_t>(kNonce + kTag)) return std::nullopt;
    const auto* raw = &decoded;
    const auto key = key_of(passphrase);
    const auto* data = reinterpret_cast<const unsigned char*>(raw->data());
    const int clen = static_cast<int>(raw->size()) - kNonce - kTag;
    std::string plain(static_cast<std::size_t>(clen), '\0');
    EVP_CIPHER_CTX* ctx = EVP_CIPHER_CTX_new();
    int len = 0;
    bool ok = ctx != nullptr && EVP_DecryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, key.data(), data) == 1 &&
              EVP_DecryptUpdate(ctx, reinterpret_cast<unsigned char*>(plain.data()), &len, data + kNonce, clen) == 1;
    int total = len;
    ok = ok && EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_SET_TAG, kTag, const_cast<unsigned char*>(data + kNonce + clen)) == 1 &&
         EVP_DecryptFinal_ex(ctx, reinterpret_cast<unsigned char*>(plain.data()) + total, &len) == 1;
    if (ctx != nullptr) EVP_CIPHER_CTX_free(ctx);
    if (!ok) return std::nullopt;
    return plain;
}

}  // namespace podclass::util
