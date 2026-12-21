// claim_routes.hpp - POST /api/v1/claims/check {text, source?, language?} -> {claims: [{claim, verdict, quote, note}], checked_against_source}
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/claim_service.hpp"

namespace podclass::api {

void register_claim_routes(Router& router, std::shared_ptr<services::ClaimService> service);

}  // namespace podclass::api
