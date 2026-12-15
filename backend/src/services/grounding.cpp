#include "services/grounding.hpp"

#include <array>
#include <string_view>

#include "util/text.hpp"

namespace podclass::services {
namespace {

constexpr auto kStop = std::to_array<std::string_view>({
    "the", "and", "for", "are", "was", "were", "this", "that", "with", "from", "have", "has", "had", "not", "but",
    "you", "your", "can", "will", "would", "should", "could", "its", "their", "there", "then", "than", "which",
    "what", "when", "where", "who", "how", "why", "into", "also", "about", "over", "such", "each", "some", "any",
    "all", "one", "two", "use", "used", "using", "let", "say", "see", "now", "here", "just", "like", "more",
    "most", "very", "hai", "hain", "ka", "ki", "ke", "ko", "se", "mein", "aur", "yeh", "woh", "kya", "toh"});

bool is_stop(const std::string& w) {
    for (const auto s : kStop) {
        if (s == w) return true;
    }
    return false;
}

bool word_byte(unsigned char c) { return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c >= 0x80; }

std::string stem(std::string w) {
    auto ends = [&](std::string_view suffix) { return w.size() > suffix.size() + 3 && w.compare(w.size() - suffix.size(), suffix.size(), suffix) == 0; };
    if (ends("ing")) w.resize(w.size() - 3);
    else if (ends("ed")) w.resize(w.size() - 2);
    else if (ends("es")) w.resize(w.size() - 2);
    else if (ends("s") && w.back() == 's' && w[w.size() - 2] != 's') w.pop_back();
    return w;
}

}  // namespace

std::vector<std::string> Grounding::content_words(std::string_view text) {
    std::vector<std::string> out;
    std::string cur;
    auto flush = [&] {
        if (cur.size() >= 3) {
            auto w = stem(cur);
            if (!is_stop(w)) out.push_back(std::move(w));
        }
        cur.clear();
    };
    for (std::size_t i = 0; i < text.size(); ++i) {
        const auto c = static_cast<unsigned char>(text[i]);
        if (c == 0xE0 && i + 2 < text.size() && static_cast<unsigned char>(text[i + 1]) == 0xA5 &&
            static_cast<unsigned char>(text[i + 2]) == 0xA4) {  // the danda "।" ends a word, it is not part of one
            flush();
            i += 2;
        } else if (word_byte(c)) {
            cur.push_back(c >= 'A' && c <= 'Z' ? static_cast<char>(c - 'A' + 'a') : static_cast<char>(c));
        } else {
            flush();
        }
    }
    flush();
    return out;
}

Grounding::Grounding(std::string_view notes) {
    for (auto& w : content_words(notes)) notes_.insert(std::move(w));
}

std::vector<SentenceSupport> Grounding::check(std::string_view text) const {
    std::vector<SentenceSupport> out;
    for (const auto sentence : text::split_sentences(text)) {
        SentenceSupport s;
        s.text = std::string(sentence);
        const auto words = content_words(sentence);
        if (words.size() >= 3) {
            std::size_t found = 0;
            for (const auto& w : words) found += notes_.count(w);
            s.counted = true;
            s.support = static_cast<double>(found) / static_cast<double>(words.size());
            s.grounded = s.support >= kThreshold;
        }
        out.push_back(std::move(s));
    }
    return out;
}

double Grounding::score(std::string_view text) const {
    int counted = 0;
    int grounded = 0;
    for (const auto& s : check(text)) {
        counted += s.counted ? 1 : 0;
        grounded += s.grounded ? 1 : 0;
    }
    return counted == 0 ? -1.0 : static_cast<double>(grounded) / counted;
}

}  // namespace podclass::services
