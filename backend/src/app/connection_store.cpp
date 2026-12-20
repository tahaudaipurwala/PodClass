#include "app/connection_store.hpp"

#include <fstream>
#include <nlohmann/json.hpp>

#include "util/crypto.hpp"
#include "util/secret_box.hpp"

namespace podclass::app {

ConnectionStore::ConnectionStore(std::filesystem::path folder, std::string passphrase_from_settings)
    : file_(folder / "connection.json"), passphrase_(std::move(passphrase_from_settings)) {
    if (!passphrase_.empty()) return;
    const auto key_file = folder / "secret.key";
    {
        std::ifstream in(key_file);
        std::getline(in, passphrase_);
    }
    if (passphrase_.size() >= 32) return;
    passphrase_ = util::secure_random_hex(32);
    std::ofstream(key_file, std::ios::trunc) << passphrase_ << '\n';
    std::error_code ec;
    std::filesystem::permissions(key_file, std::filesystem::perms::owner_read | std::filesystem::perms::owner_write,
                                 std::filesystem::perm_options::replace, ec);  // no effect on Windows; harmless
}

std::optional<CustomConnection> ConnectionStore::load() const {
    std::ifstream in(file_);
    if (!in) return std::nullopt;
    const auto j = nlohmann::json::parse(in, nullptr, false);
    if (!j.is_object()) return std::nullopt;
    CustomConnection c;
    c.kind = j.value("kind", "openai");
    c.base_url = j.value("base_url", "");
    c.model = j.value("model", "");
    if (const auto sealed = j.value("sealed_key", ""); !sealed.empty()) {
        const auto key = util::open_secret(sealed, passphrase_);
        if (!key) return std::nullopt;  // damaged, or the passphrase changed: treat as not connected
        c.api_key = *key;
    }
    return c;
}

bool ConnectionStore::save(const CustomConnection& c) const {
    nlohmann::json j{{"kind", c.kind}, {"base_url", c.base_url}, {"model", c.model},
                     {"sealed_key", c.api_key.empty() ? "" : util::seal_secret(c.api_key, passphrase_)}};
    std::ofstream out(file_, std::ios::trunc);
    out << j.dump();
    return static_cast<bool>(out);
}

void ConnectionStore::clear() const {
    std::error_code ec;
    std::filesystem::remove(file_, ec);
}

}  // namespace podclass::app
