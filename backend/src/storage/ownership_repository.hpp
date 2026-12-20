// ownership_repository.hpp - who made which lesson, podcast, session, conversation or image.
#pragma once

#include <optional>
#include <string>

#include "domain/result.hpp"

namespace podclass::storage {

class IOwnershipRepository {
public:
    virtual ~IOwnershipRepository() = default;
    // Records the owner once; a second claim for the same item is ignored.
    virtual Result<void> claim(const std::string& kind, const std::string& id, const std::string& user_id) = 0;
    // nullopt = nobody (data made before accounts existed, or with sign-in off).
    virtual Result<std::optional<std::string>> owner(const std::string& kind, const std::string& id) = 0;
};

}  // namespace podclass::storage
