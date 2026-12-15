// grounding.hpp - a cheap check of how much of a spoken explanation comes from the student's own notes.
//
// For each sentence it asks: do most of its content words appear in the notes? That is WORD OVERLAP. It cannot tell
// whether a sentence is true or whether it means the same as the notes. A sentence the notes do not support is
// "added by the model": it may be correct general knowledge or an error. The check only says where to look.
#pragma once

#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

namespace podclass::services {

struct SentenceSupport {
    std::string text;
    double support = 0.0;  // share of its content words found in the notes, 0..1
    bool counted = false;  // false for short sentences (fewer than 3 content words): no verdict
    bool grounded = false; // counted and support >= threshold
};

class Grounding {
public:
    static constexpr double kThreshold = 0.5;
    explicit Grounding(std::string_view notes);

    [[nodiscard]] std::vector<SentenceSupport> check(std::string_view text) const;
    // Share of the counted sentences that are grounded; -1 when there is nothing to judge.
    [[nodiscard]] double score(std::string_view text) const;

    // Content words of a text: lower-cased, light stemming, stopwords and words under 3 letters removed.
    [[nodiscard]] static std::vector<std::string> content_words(std::string_view text);

private:
    std::unordered_set<std::string> notes_;
};

}  // namespace podclass::services
