// review_service.hpp - spaced review of a lesson's own content (cards, schedule, mastery estimate).
#pragma once

#include <functional>
#include <memory>
#include <string>

#include "storage/review_repository.hpp"

namespace podclass::services {

class ReviewService {
public:
    ReviewService(std::shared_ptr<storage::IReviewRepository> repo, std::function<std::int64_t()> now);

    [[nodiscard]] Result<int> make_cards(const std::string& lesson_id);
    [[nodiscard]] Result<std::vector<storage::Concept>> due(int limit);
    // Applies the grade: new schedule, new knowledge estimate, new due time. Returns the updated card.
    [[nodiscard]] Result<storage::Concept> grade(const std::string& concept_id, domain::Grade grade);
    [[nodiscard]] Result<storage::MasterySummary> summary();

private:
    std::shared_ptr<storage::IReviewRepository> repo_;
    std::function<std::int64_t()> now_;
};

}  // namespace podclass::services
