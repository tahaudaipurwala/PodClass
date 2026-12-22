#include "api/ownership.hpp"

#include <algorithm>
#include <nlohmann/json.hpp>

#include "domain/voice.hpp"

namespace podclass::api::ownership {
namespace {

using nlohmann::json;

constexpr const char* kPrefix = "/api/v1/";

std::vector<std::string> segments(const std::string& path) {
    std::vector<std::string> out;
    if (path.rfind(kPrefix, 0) != 0) return out;
    std::size_t pos = std::string(kPrefix).size();
    while (pos <= path.size()) {
        auto end = path.find('/', pos);
        if (end == std::string::npos) end = path.size();
        if (end > pos) out.push_back(path.substr(pos, end - pos));
        pos = end + 1;
    }
    return out;
}

// "lessons" -> "lesson" and so on; empty for anything that is not an owned collection.
std::string kind_of(const std::string& collection) {
    if (collection == "lessons") return "lesson";
    if (collection == "podcasts") return "podcast";
    if (collection == "sessions") return "session";
    if (collection == "images") return "image";
    if (collection == "own-voices") return "own_voice";
    if (collection == "vivas") return "viva";
    if (collection == "quizzes") return "quiz";
    return {};
}

bool visible(const std::shared_ptr<storage::IOwnershipRepository>& repo, const std::string& user, const std::string& kind,
             const std::string& id) {
    auto owner = repo->owner(kind, id);
    if (!owner) return true;  // a storage hiccup must not lock anybody out of their own work
    return !owner->has_value() || **owner == user;
}

void filter_array(json& array, const std::function<bool(const json&)>& keep) {
    if (!array.is_array()) return;
    json out = json::array();
    for (auto& item : array) {
        if (keep(item)) out.push_back(std::move(item));
    }
    array = std::move(out);
}

}  // namespace

std::optional<ApiResponse> before(ApiRequest& request, const std::string& user_id,
                                  const std::shared_ptr<storage::IOwnershipRepository>& repo) {
    request.user_id = user_id;
    request.may_access = [repo, user_id](const std::string& kind, const std::string& id) {
        return visible(repo, user_id, kind, id);
    };
    const auto seg = segments(request.path);
    auto hidden = [&] { return error_response(404, "not_found", "no such item", false, request.request_id); };
    if (seg.size() >= 2) {
        if (const auto kind = kind_of(seg[0]); !kind.empty()) {
            if (!visible(repo, user_id, kind, seg[1])) return hidden();
        } else if (seg[0] == "agent" && seg.size() >= 3 && seg[1] == "conversations") {
            if (!visible(repo, user_id, "conversation", seg[2])) return hidden();
        } else if (seg[0] == "progress" && seg.size() >= 3) {
            if (!visible(repo, user_id, seg[1], seg[2])) return hidden();
        }
    }
    // A public link is a one-way door: only the recorded owner may open or close it (lessons made before accounts
    // existed have no owner, and are not shared by whoever happens to be signed in).
    if (seg.size() == 3 && seg[0] == "lessons" && seg[2] == "share" && request.method != Method::Get) {
        auto owner = repo->owner("lesson", seg[1]);
        if (!owner || !owner->has_value() || **owner != user_id) return hidden();
    }
    // Somebody else's own voice must not be usable by guessing its id.
    if (seg.size() == 3 && seg[0] == "voices" && seg[2] == "preview" && VoiceLibrary::is_own(seg[1]) &&
        !visible(repo, user_id, "own_voice", seg[1])) {
        return hidden();
    }
    if ((request.method == Method::Post || request.method == Method::Put) && !seg.empty() &&
        (seg[0] == "lessons" || seg[0] == "podcasts" || seg[0] == "sessions" || seg[0] == "live")) {
        const json body = json::parse(request.body, nullptr, false);
        if (body.is_object()) {
            std::vector<std::string> ids;
            if (body.contains("voice") && body["voice"].is_string()) ids.push_back(body["voice"].get<std::string>());
            if (body.contains("voices") && body["voices"].is_object()) {
                for (const auto& [role, v] : body["voices"].items()) {
                    if (v.is_string()) ids.push_back(v.get<std::string>());
                }
            }
            for (const auto& id : ids) {
                if (VoiceLibrary::is_own(id) && !visible(repo, user_id, "own_voice", id)) {
                    return error_response(400, "invalid_argument", "that voice is not available to you", false, request.request_id);
                }
            }
        }
    }
    if (seg.size() == 1 && seg[0] == "bookmarks") {
        if (request.method == Method::Get) {
            const auto k = request.query.find("kind");
            const auto i = request.query.find("id");
            if (k != request.query.end() && i != request.query.end() && !visible(repo, user_id, k->second, i->second)) return hidden();
        } else if (request.method == Method::Post) {
            const json body = json::parse(request.body, nullptr, false);
            if (body.is_object() && body.contains("kind") && body["kind"].is_string() && body.contains("id") && body["id"].is_string() &&
                !visible(repo, user_id, body["kind"].get<std::string>(), body["id"].get<std::string>())) {
                return hidden();
            }
        }
    }
    if (seg.size() == 2 && seg[0] == "review" && seg[1] == "due") {
        // Other people's cards are dropped after the lookup, so ask for more than the person wants.
        request.query["__wanted"] = request.query.count("limit") ? request.query["limit"] : "10";
        request.query["limit"] = "50";
    }
    return std::nullopt;
}

void after(const ApiRequest& request, ApiResponse& response, const std::shared_ptr<storage::IOwnershipRepository>& repo) {
    if (request.user_id.empty() || response.status < 200 || response.status >= 300 || response.body.empty() ||
        response.content_type != "application/json") {
        return;
    }
    const auto seg = segments(request.path);
    if (seg.empty()) return;

    if (request.method == Method::Post) {
        std::string kind;
        std::string key = "id";
        if (seg.size() == 1) kind = kind_of(seg[0]);
        if (seg.size() == 2 && seg[0] == "agent" && seg[1] == "conversations") kind = "conversation";
        if (seg.size() == 2 && seg[0] == "review" && seg[1] == "episode") {
            kind = "lesson";
            key = "lesson_id";
        }
        if (seg.size() == 3 && seg[0] == "lessons" && seg[2] == "viva") kind = "viva";
        if (seg.size() == 3 && seg[0] == "lessons" && seg[2] == "quiz") kind = "quiz";
        if (seg.size() == 3 && seg[0] == "agent" && seg[1] == "conversations") return;
        if (kind.empty()) return;
        const json body = json::parse(response.body, nullptr, false);
        if (body.is_object() && body.contains(key) && body[key].is_string()) {
            (void)repo->claim(kind, body[key].get<std::string>(), request.user_id);
        }
        return;
    }
    if (request.method != Method::Get) return;

    json body = json::parse(response.body, nullptr, false);
    if (!body.is_object()) return;
    const auto mine = [&](const std::string& kind, const json& item, const char* id_key) {
        return item.is_object() && item.contains(id_key) && item[id_key].is_string() &&
               visible(repo, request.user_id, kind, item[id_key].get<std::string>());
    };
    bool changed = false;
    if (seg.size() == 1 && (seg[0] == "lessons" || seg[0] == "podcasts" || seg[0] == "sessions") && body.contains(seg[0])) {
        const auto kind = kind_of(seg[0]);
        filter_array(body[seg[0]], [&](const json& i) { return mine(kind, i, "id"); });
        changed = true;
    } else if (seg.size() == 1 && seg[0] == "library" && body.contains("items")) {
        filter_array(body["items"], [&](const json& i) {
            return i.is_object() && i.contains("kind") && i["kind"].is_string() && mine(i["kind"].get<std::string>(), i, "id");
        });
        changed = true;
    } else if (seg.size() == 2 && seg[0] == "review" && seg[1] == "due" && body.contains("cards")) {
        filter_array(body["cards"], [&](const json& i) { return mine("lesson", i, "lesson_id"); });
        std::size_t wanted = 10;
        if (const auto w = request.query.find("__wanted"); w != request.query.end()) wanted = static_cast<std::size_t>(std::max(1, std::atoi(w->second.c_str())));
        while (body["cards"].size() > wanted) body["cards"].erase(body["cards"].size() - 1);
        changed = true;
    } else if (seg.size() == 2 && seg[0] == "review" && seg[1] == "summary" && body.contains("lessons")) {
        filter_array(body["lessons"], [&](const json& i) { return mine("lesson", i, "lesson_id"); });
        long total = 0, due = 0, mastered = 0;
        double sum = 0;
        for (const auto& l : body["lessons"]) {
            const long cards = l.value("cards", 0);
            total += cards;
            due += l.value("due", 0);
            mastered += l.value("mastered", 0);
            sum += l.value("average_p_known", 0.0) * static_cast<double>(cards);
        }
        body["total"] = total;
        body["due"] = due;
        body["mastered"] = mastered;
        body["average_p_known"] = total > 0 ? sum / static_cast<double>(total) : 0.0;
        changed = true;
    }
    if (changed) response.body = body.dump();
}

}  // namespace podclass::api::ownership
