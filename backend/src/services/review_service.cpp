#include "services/review_service.hpp"

#include "domain/error.hpp"

namespace podclass::services {

ReviewService::ReviewService(std::shared_ptr<storage::IReviewRepository> repo, std::function<std::int64_t()> now)
    : repo_(std::move(repo)), now_(std::move(now)) {}

Result<int> ReviewService::make_cards(const std::string& lesson_id) { return repo_->sync_lesson(lesson_id, now_()); }

Result<std::vector<storage::Concept>> ReviewService::due(int limit) { return repo_->due(now_(), limit); }

Result<storage::Concept> ReviewService::grade(const std::string& concept_id, domain::Grade grade) {
    auto card = repo_->get_concept(concept_id);
    if (!card) return card.error();
    const auto now = now_();
    const auto next = domain::schedule(card->schedule, grade);
    card->schedule = next.schedule;
    card->p_known = domain::update_knowledge(card->p_known, grade);
    card->due_at = now + next.due_in_seconds;
    card->last_reviewed_at = now;
    if (auto saved = repo_->save_review(*card); !saved) return saved.error();
    return *card;
}

Result<storage::MasterySummary> ReviewService::summary() { return repo_->summary(now_()); }

}  // namespace podclass::services
