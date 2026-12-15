#include "app/agent_toolbox.hpp"

#include <algorithm>
#include <cctype>

namespace podclass::app {
namespace {

using nlohmann::json;

std::string lower(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return s;
}

class Toolbox final : public services::IAgentToolbox {
public:
    Toolbox(api::StatusInfo status, std::shared_ptr<storage::ILessonRepository> lessons,
            std::shared_ptr<services::LessonService> lesson_service, std::shared_ptr<services::PodcastService> podcasts)
        : status_(std::move(status)), lessons_(std::move(lessons)), lesson_service_(std::move(lesson_service)),
          podcasts_(std::move(podcasts)) {}

    json get_status() override {
        return {{"model_providers", status_.llm_providers}, {"speech", status_.speech_on}, {"hindi_speech", status_.hindi_speech},
                {"speech_to_text", status_.listening_on}, {"photo_reading", status_.photo_reading}};
    }
    json list_lessons(int limit) override { return summaries([](const auto&) { return true; }, limit); }
    json find_lessons(const std::string& query) override {
        const auto q = lower(query);
        return summaries([&](const storage::LessonSummary& s) { return lower(s.title).find(q) != std::string::npos; }, 20);
    }
    Result<json> create_lesson(const std::string& notes, const std::string& language, const std::string& level) override {
        services::LessonRequest request;
        request.notes = notes;
        request.language = language;
        request.level = level;
        auto id = lesson_service_->start(request);
        if (!id) return id.error();
        return json{{"lesson_id", *id}, {"open", "#/lesson/" + *id}, {"status", "generating"}};
    }
    Result<json> create_podcast(const std::string& notes, const std::string& language, int hosts, int minutes) override {
        services::PodcastRequest request;
        request.notes = notes;
        request.options.language = language;
        request.options.host_count = hosts;
        request.options.target_minutes = minutes;
        auto id = podcasts_->start(request);
        if (!id) return id.error();
        return json{{"podcast_id", *id}, {"open", "#/podcast/" + *id}, {"status", "generating"}};
    }

private:
    template <typename Pred>
    json summaries(Pred keep, int limit) {
        json out = json::array();
        auto list = lessons_->list(200, 0);
        if (!list) return {{"error", list.error().message}};
        for (const auto& s : *list) {
            if (!keep(s)) continue;
            out.push_back({{"id", s.id}, {"title", s.title}, {"language", s.language}, {"level", s.level}, {"segments", s.segment_count}});
            if (static_cast<int>(out.size()) >= limit) break;
        }
        return out;
    }
    api::StatusInfo status_;
    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<services::LessonService> lesson_service_;
    std::shared_ptr<services::PodcastService> podcasts_;
};

}  // namespace

std::shared_ptr<services::IAgentToolbox> make_agent_toolbox(
    api::StatusInfo status, std::shared_ptr<storage::ILessonRepository> lessons,
    std::shared_ptr<services::LessonService> lesson_service, std::shared_ptr<services::PodcastService> podcasts) {
    return std::make_shared<Toolbox>(std::move(status), std::move(lessons), std::move(lesson_service), std::move(podcasts));
}

}  // namespace podclass::app
