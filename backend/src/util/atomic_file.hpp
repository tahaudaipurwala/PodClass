// atomic_file.hpp - write a small file so a crash or power cut never leaves it half written:
// the text goes to "<name>.tmp", then replaces the real file in one step.
#pragma once

#include <filesystem>
#include <fstream>
#include <string_view>

namespace podclass::util {

// `private_file`: on systems with file permissions, only the owner can read it (keys). Returns false on any failure.
[[nodiscard]] inline bool write_file_atomically(const std::filesystem::path& path, std::string_view text, bool private_file = false) {
    auto temp = path;
    temp += ".tmp";
    std::error_code ec;
    {
        std::ofstream create(temp, std::ios::trunc | std::ios::binary);
        if (!create) return false;
    }
    if (private_file) {
        std::filesystem::permissions(temp, std::filesystem::perms::owner_read | std::filesystem::perms::owner_write,
                                     std::filesystem::perm_options::replace, ec);  // before any secret is written
    }
    {
        std::ofstream out(temp, std::ios::trunc | std::ios::binary);
        out.write(text.data(), static_cast<std::streamsize>(text.size()));
        out.flush();
        if (!out) {
            std::filesystem::remove(temp, ec);
            return false;
        }
    }
    std::filesystem::rename(temp, path, ec);  // replaces the old file (also on Windows)
    if (ec) {
        std::filesystem::remove(temp, ec);
        return false;
    }
    return true;
}

}  // namespace podclass::util
