// concept_map_service.hpp - a finished lesson drawn as a map of ideas: boxes (concepts) joined by labelled arrows.
//
// The model lists the concepts and how they connect; this class checks and cleans what comes back (no dangling
// arrows, no duplicates, no self-loops, size limits) so the page can draw it safely. The lesson text is untrusted
// data. Honest limit: the map is the model's reading of the lesson; it can miss or invent a link. Not stored: it is
// remembered in memory per lesson (a restart forgets it).
#pragma once

#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"
#include "storage/lesson_repository.hpp"

namespace podclass::services {

struct ConceptNode {
    std::string id;       // "c1", "c2", ...
    std::string label;    // 1-5 words
    std::string summary;  // one sentence from the lesson
};

struct ConceptEdge {
    std::string from, to;
    std::string label;  // "causes", "is part of", ...
};

struct ConceptMap {
    std::string lesson_id, title;
    std::vector<ConceptNode> nodes;
    std::vector<ConceptEdge> edges;
};

class ConceptMapService {
public:
    static constexpr std::size_t kMinNodes = 3;
    static constexpr std::size_t kMaxNodes = 16;
    static constexpr std::size_t kMaxEdges = 30;

    ConceptMapService(std::shared_ptr<storage::ILessonRepository> lessons, std::shared_ptr<providers::ILLMProvider> llm);

    // `refresh` asks the model again instead of returning the remembered map.
    [[nodiscard]] Result<ConceptMap> get(const std::string& lesson_id, bool refresh, std::stop_token token);

    // Turns the model's JSON into a clean map or an error (public so it can be tested without a model).
    [[nodiscard]] static Result<ConceptMap> clean(const nlohmann::json& raw);

private:
    std::shared_ptr<storage::ILessonRepository> lessons_;
    std::shared_ptr<providers::ILLMProvider> llm_;
    std::mutex mutex_;
    std::map<std::string, ConceptMap> cache_;
};

}  // namespace podclass::services
