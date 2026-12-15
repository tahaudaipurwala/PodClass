// agent_toolbox.hpp - connects the agent's tools to the real services.
#pragma once

#include <memory>

#include "api/status_routes.hpp"
#include "services/agent_service.hpp"
#include "services/lesson_service.hpp"
#include "services/podcast_service.hpp"
#include "storage/lesson_repository.hpp"

namespace podclass::app {

[[nodiscard]] std::shared_ptr<services::IAgentToolbox> make_agent_toolbox(
    api::StatusInfo status, std::shared_ptr<storage::ILessonRepository> lessons,
    std::shared_ptr<services::LessonService> lesson_service, std::shared_ptr<services::PodcastService> podcasts);

}  // namespace podclass::app
