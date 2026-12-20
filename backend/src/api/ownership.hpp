// ownership.hpp - "people see only their own things" when sign-in is on.
//
// Applied by the gateway around every handler: before it (is this item yours?) and after it (remember who made a new
// item; hide other people's items from lists). With sign-in off there is one anonymous person and none of this runs.
//
// Things made before accounts existed have no owner and stay visible to everyone who is signed in.
// Audio files are addressed by a hash of their content and are not individually protected.
#pragma once

#include <memory>
#include <optional>

#include "api/api_types.hpp"
#include "storage/ownership_repository.hpp"

namespace podclass::api::ownership {

// Sets request.user_id and request.may_access, then answers 404 for another person's item.
[[nodiscard]] std::optional<ApiResponse> before(ApiRequest& request, const std::string& user_id,
                                                const std::shared_ptr<storage::IOwnershipRepository>& repo);

// Records the owner of a newly made item and filters lists.
void after(const ApiRequest& request, ApiResponse& response, const std::shared_ptr<storage::IOwnershipRepository>& repo);

}  // namespace podclass::api::ownership
