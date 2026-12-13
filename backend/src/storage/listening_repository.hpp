// listening_repository.hpp - where the listener left off, their bookmarks, and the library listing (Module I).
//
// An "item" is something saved in the library: a lesson, a podcast or a long-form session. Lessons that are
// parts of a session are not items of their own; the session is.
#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "domain/result.hpp"

namespace podclass::storage {

enum class ItemKind { Lesson, Podcast, Session };
[[nodiscard]] std::string_view to_string(ItemKind kind) noexcept;
[[nodiscard]] std::optional<ItemKind> item_kind_from(std::string_view text) noexcept;

// Where in an item: `part` (session part; 0 for lessons and podcasts), `segment` (lesson segment or podcast turn),
// and `offset_ms` into that segment or turn.
struct ListenPosition {
    int part = 0;
    int segment = 0;
    int offset_ms = 0;
};

struct Progress {
    ListenPosition position;
    bool completed = false;
    std::int64_t updated_at = 0;
};

struct NewBookmark {
    ItemKind kind{ItemKind::Lesson};
    std::string item_id;
    ListenPosition position;
    std::string note;  // up to 200 characters, may be empty
};

struct Bookmark {
    std::string id;  // "bm_" + 16 hex
    ItemKind kind{ItemKind::Lesson};
    std::string item_id;
    ListenPosition position;
    std::string note;
    std::int64_t created_at = 0;
};

struct LibraryQuery {
    std::string text;                 // substring of the title; empty = all
    std::optional<ItemKind> kind;     // only this kind
    bool in_progress = false;         // only items with saved, unfinished progress, most recently listened first
    int limit = 20;
    int offset = 0;
};

struct LibraryItem {
    ItemKind kind{ItemKind::Lesson};
    std::string id;
    std::string title;
    std::string language;
    std::string status;
    std::int64_t created_at = 0;
    std::int64_t duration_ms = 0;  // lesson: voiced so far; podcast: the episode; session: planned minutes
    int part_count = 1;
    int bookmark_count = 0;
    std::optional<Progress> progress;
};

class IListeningRepository {
public:
    virtual ~IListeningRepository() = default;

    // How many playable units each part has: lesson {segments}, podcast {turns}, session one number per part
    // (0 while the part has no lesson). nullopt = no such item.
    virtual Result<std::optional<std::vector<int>>> item_shape(ItemKind kind, const std::string& id) = 0;

    virtual Result<void> save_progress(ItemKind kind, const std::string& id, const ListenPosition& position, bool completed) = 0;
    virtual Result<std::optional<Progress>> get_progress(ItemKind kind, const std::string& id) = 0;

    // Conflict after 200 bookmarks on one item.
    virtual Result<std::string> add_bookmark(const NewBookmark& bookmark) = 0;
    virtual Result<std::vector<Bookmark>> list_bookmarks(ItemKind kind, const std::string& id) = 0;  // oldest first
    virtual Result<void> remove_bookmark(const std::string& id) = 0;                                 // NotFound

    virtual Result<std::vector<LibraryItem>> list_library(const LibraryQuery& query) = 0;

protected:
    IListeningRepository() = default;
    IListeningRepository(const IListeningRepository&) = default;
    IListeningRepository& operator=(const IListeningRepository&) = default;
};

inline constexpr int kMaxBookmarksPerItem = 200;
inline constexpr std::size_t kMaxBookmarkNoteCharacters = 200;

}  // namespace podclass::storage
