// agent_routes.hpp - the PodClass Agent API.
//   GET  /api/v1/agent/tools                     the fixed tool list
//   POST /api/v1/agent/conversations             -> {"id"}
//   GET  /api/v1/agent/conversations/{id}        -> events, state, pending action
//   POST /api/v1/agent/conversations/{id}/messages   {"text"}            -> snapshot
//   POST /api/v1/agent/conversations/{id}/decision   {"approve": bool}   -> snapshot
#pragma once

#include <memory>

#include "api/router.hpp"
#include "services/agent_service.hpp"

namespace podclass::api {

void register_agent_routes(Router& router, std::shared_ptr<services::AgentService> agent);

}  // namespace podclass::api
