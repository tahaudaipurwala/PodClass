#include "util/base64.hpp"

#include <cstdint>

namespace podclass::util {

std::string base64_encode(std::string_view bytes) {
    static constexpr char kAlphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    out.reserve((bytes.size() + 2) / 3 * 4);
    std::size_t i = 0;
    for (; i + 3 <= bytes.size(); i += 3) {
        const auto n = (static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i])) << 16) |
                       (static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i + 1])) << 8) |
                       static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i + 2]));
        out.push_back(kAlphabet[(n >> 18) & 63U]);
        out.push_back(kAlphabet[(n >> 12) & 63U]);
        out.push_back(kAlphabet[(n >> 6) & 63U]);
        out.push_back(kAlphabet[n & 63U]);
    }
    const std::size_t left = bytes.size() - i;
    if (left == 1) {
        const auto n = static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i])) << 16;
        out.push_back(kAlphabet[(n >> 18) & 63U]);
        out.push_back(kAlphabet[(n >> 12) & 63U]);
        out += "==";
    } else if (left == 2) {
        const auto n = (static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i])) << 16) |
                       (static_cast<std::uint32_t>(static_cast<std::uint8_t>(bytes[i + 1])) << 8);
        out.push_back(kAlphabet[(n >> 18) & 63U]);
        out.push_back(kAlphabet[(n >> 12) & 63U]);
        out.push_back(kAlphabet[(n >> 6) & 63U]);
        out.push_back('=');
    }
    return out;
}

bool base64_decode(std::string_view text, std::string& out) {
    out.clear();
    out.reserve(text.size() / 4 * 3);
    std::uint32_t buffer = 0;
    int bits = 0;
    for (const char c : text) {
        std::uint32_t v = 0;
        if (c >= 'A' && c <= 'Z') v = static_cast<std::uint32_t>(c - 'A');
        else if (c >= 'a' && c <= 'z') v = static_cast<std::uint32_t>(c - 'a' + 26);
        else if (c >= '0' && c <= '9') v = static_cast<std::uint32_t>(c - '0' + 52);
        else if (c == '+' || c == '-') v = 62;  // '-' and '_' are the URL-safe forms
        else if (c == '/' || c == '_') v = 63;
        else if (c == '=' || c == '\n' || c == '\r' || c == ' ' || c == '\t') continue;
        else return false;
        buffer = (buffer << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<char>((buffer >> static_cast<unsigned>(bits)) & 0xFFU));
        }
    }
    return true;
}

}  // namespace podclass::util
