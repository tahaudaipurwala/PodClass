// connection_store.hpp - remembers the AI the person connected in Settings. The key is encrypted on disk
// (AES-256-GCM); the passphrase is PODCLASS_SECRET_KEY, or a random one kept in the data folder.
#pragma once

#include <filesystem>
#include <optional>
#include <string>

#include "app/provider_factory.hpp"

namespace podclass::app {

class ConnectionStore {
public:
    ConnectionStore(std::filesystem::path folder, std::string passphrase_from_settings);
    [[nodiscard]] std::optional<CustomConnection> load() const;
    [[nodiscard]] bool save(const CustomConnection& connection) const;
    void clear() const;

private:
    std::filesystem::path file_;
    std::string passphrase_;
};

}  // namespace podclass::app
