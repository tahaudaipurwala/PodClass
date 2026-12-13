#include <gtest/gtest.h>

#include <map>
#include <nlohmann/json.hpp>

#include "api/api_gateway.hpp"
#include "api/library_routes.hpp"
#include "api/listening_routes.hpp"
#include "fakes/sample_lesson.hpp"
#include "services/library_service.hpp"
#include "storage/audio_store.hpp"
#include "storage/sqlite_lesson_repository.hpp"
#include "util/ids.hpp"

using namespace podclass;
using namespace podclass::storage;
using nlohmann::json;

namespace {

struct Rig {
    std::shared_ptr<SqliteLessonRepository> repo = std::move(SqliteLessonRepository::open({})).value();
    std::filesystem::path dir = std::filesystem::temp_directory_path() / ("podclass_listen_" + util::random_hex(8));
    std::unique_ptr<api::ApiGateway> gateway;
    std::shared_ptr<services::LibraryService> library;

    Rig() {
        library = std::make_shared<services::LibraryService>(repo, repo, repo, repo, repo, std::make_shared<AudioStore>(dir));
        api::Router router;
        api::register_listening_routes(router, repo, nullptr);
        api::register_library_routes(router, library);
        api::GatewayOptions options;
        options.rate_burst = 1000;
        gateway = std::make_unique<api::ApiGateway>(std::move(router), options);
    }
    ~Rig() { std::filesystem::remove_all(dir); }

    std::string lesson(const std::string& title, int segments, int ms_each = 1000) {
        const auto id = util::new_lesson_id();
        EXPECT_TRUE(repo->create({id, "en", "undergraduate", ""}));
        for (int i = 0; i < segments; ++i) {
            StoredSegment s;
            s.index = i;
            s.display_text = "d";
            s.spoken_text = "s";
            s.audio_hash = std::string(64, 'a');
            s.duration_ms = ms_each;
            EXPECT_TRUE(repo->add_segment(id, s));
        }
        EXPECT_TRUE(repo->finish(id, LessonStatus::Completed, std::nullopt));
        EXPECT_TRUE(repo->set_title(id, title));
        return id;
    }
    std::string session(const std::string& title, int parts) {
        NewSession s;
        s.id = util::new_session_id();
        s.language = "en";
        s.level = "school";
        s.notes = "n";
        EXPECT_TRUE(repo->create_session(s));
        LongFormPlan plan{title, "en", {}};
        for (int i = 0; i < parts; ++i) plan.parts.push_back({"Part " + std::to_string(i), "Covers thing number " + std::to_string(i), 5});
        EXPECT_TRUE(repo->save_plan(s.id, plan));
        return s.id;
    }
    api::ApiResponse call(api::Method method, const std::string& path, const std::string& body = "",
                          std::map<std::string, std::string> query = {}) {
        api::ApiRequest q;
        q.method = method;
        q.path = path;
        q.body = body;
        q.query = std::move(query);
        q.client_ip = "1.2.3.4";
        q.request_id = "req_t";
        if (!body.empty()) q.headers["content-type"] = "application/json";
        return gateway->handle(std::move(q));
    }
};

}  // namespace

TEST(Listening, ProgressIsSavedPerItemAndOverwritten) {
    Rig r;
    const auto a = r.lesson("A", 3);
    EXPECT_FALSE(r.repo->get_progress(ItemKind::Lesson, a).value().has_value());
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, a, {0, 1, 4200}, false));
    auto p = r.repo->get_progress(ItemKind::Lesson, a).value();
    ASSERT_TRUE(p);
    EXPECT_EQ(p->position.segment, 1);
    EXPECT_EQ(p->position.offset_ms, 4200);
    EXPECT_FALSE(p->completed);
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, a, {0, 2, 0}, true));
    p = r.repo->get_progress(ItemKind::Lesson, a).value();
    EXPECT_EQ(p->position.segment, 2);
    EXPECT_TRUE(p->completed);
    EXPECT_FALSE(r.repo->get_progress(ItemKind::Podcast, a).value().has_value());  // kinds do not mix
}

TEST(Listening, ShapeTellsHowManyUnitsEachPartHas) {
    Rig r;
    const auto a = r.lesson("A", 3);
    EXPECT_EQ(r.repo->item_shape(ItemKind::Lesson, a).value().value(), std::vector<int>{3});
    EXPECT_FALSE(r.repo->item_shape(ItemKind::Lesson, "lsn_missing").value().has_value());
    const auto s = r.session("S", 2);
    EXPECT_EQ(r.repo->item_shape(ItemKind::Session, s).value().value(), (std::vector<int>{0, 0}));
    ASSERT_TRUE(r.repo->set_part(s, 1, PartStatus::Ready, a));
    EXPECT_EQ(r.repo->item_shape(ItemKind::Session, s).value().value(), (std::vector<int>{0, 3}));
}

TEST(Listening, BookmarksAreListedOldestFirstAndCapped) {
    Rig r;
    const auto a = r.lesson("A", 2);
    const auto b1 = r.repo->add_bookmark({ItemKind::Lesson, a, {0, 0, 10}, "first"}).value();
    ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Lesson, a, {0, 1, 20}, "second"}));
    const auto list = r.repo->list_bookmarks(ItemKind::Lesson, a).value();
    ASSERT_EQ(list.size(), 2U);
    EXPECT_EQ(list[0].id, b1);
    EXPECT_EQ(list[1].note, "second");
    EXPECT_EQ(r.repo->remove_bookmark(b1).has_value(), true);
    EXPECT_EQ(r.repo->remove_bookmark(b1).error().code, ErrorCode::NotFound);
    for (int i = 0; i < kMaxBookmarksPerItem - 1; ++i) ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Lesson, a, {0, 0, i}, ""}));
    EXPECT_EQ(r.repo->add_bookmark({ItemKind::Lesson, a, {0, 0, 0}, ""}).error().code, ErrorCode::Conflict);
}

TEST(Listening, LibraryListsAllKindsNewestFirstWithoutSessionPartLessons) {
    Rig r;
    const auto plain = r.lesson("Plain lesson", 2, 3000);
    const auto part_lesson = r.lesson("Hidden part", 1);
    const auto s = r.session("Big session", 3);
    ASSERT_TRUE(r.repo->set_part(s, 0, PartStatus::Ready, part_lesson));
    const auto list = r.repo->list_library({}).value();
    ASSERT_EQ(list.size(), 2U);
    for (const auto& i : list) EXPECT_NE(i.id, part_lesson);
    const auto find = [&](const std::string& id) { return *std::find_if(list.begin(), list.end(), [&](const LibraryItem& i) { return i.id == id; }); };
    EXPECT_EQ(find(plain).duration_ms, 6000);
    EXPECT_EQ(find(plain).part_count, 1);
    EXPECT_EQ(find(s).part_count, 3);
    EXPECT_EQ(find(s).duration_ms, 15 * 60000);
    EXPECT_FALSE(find(s).progress.has_value());
}

TEST(Listening, LibrarySearchesTitlesAndFiltersByKindAndInProgress) {
    Rig r;
    const auto a = r.lesson("How batteries work", 2);
    const auto b = r.lesson("100% of the story_of Ohm", 2);
    const auto s = r.session("Batteries in depth", 2);
    EXPECT_EQ(r.repo->list_library({"batter", {}, false, 20, 0}).value().size(), 2U);
    EXPECT_EQ(r.repo->list_library({"BATTER", {}, false, 20, 0}).value().size(), 2U);  // case-insensitive
    EXPECT_EQ(r.repo->list_library({"batter", ItemKind::Session, false, 20, 0}).value().size(), 1U);
    // % and _ are plain characters, not wildcards
    EXPECT_EQ(r.repo->list_library({"100%", {}, false, 20, 0}).value().size(), 1U);
    EXPECT_EQ(r.repo->list_library({"%", {}, false, 20, 0}).value().size(), 1U);
    EXPECT_EQ(r.repo->list_library({"story_of", {}, false, 20, 0}).value().size(), 1U);
    EXPECT_EQ(r.repo->list_library({"story of", {}, false, 20, 0}).value().size(), 0U);
    EXPECT_EQ(r.repo->list_library({"x' OR '1'='1", {}, false, 20, 0}).value().size(), 0U);

    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, a, {0, 1, 5}, false));
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, b, {0, 1, 5}, true));  // finished: not "in progress"
    const auto in_progress = r.repo->list_library({"", {}, true, 20, 0}).value();
    ASSERT_EQ(in_progress.size(), 1U);
    EXPECT_EQ(in_progress[0].id, a);
    EXPECT_EQ(in_progress[0].progress->position.segment, 1);
    (void)s;
}

TEST(Listening, LibraryPagesAndCountsBookmarks) {
    Rig r;
    std::vector<std::string> ids;
    for (int i = 0; i < 5; ++i) ids.push_back(r.lesson("L" + std::to_string(i), 1));
    ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Lesson, ids[0], {}, ""}));
    ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Lesson, ids[0], {}, ""}));
    const auto all = r.repo->list_library({"", {}, false, 100, 0}).value();
    ASSERT_EQ(all.size(), 5U);
    EXPECT_EQ(r.repo->list_library({"", {}, false, 2, 0}).value().size(), 2U);
    EXPECT_EQ(r.repo->list_library({"", {}, false, 2, 4}).value().size(), 1U);
    for (const auto& i : all) EXPECT_EQ(i.bookmark_count, i.id == ids[0] ? 2 : 0);
}

TEST(Listening, DeletingAnItemRemovesItsProgressAndBookmarks) {
    Rig r;
    const auto a = r.lesson("A", 2);
    const auto keep = r.lesson("B", 2);
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, a, {0, 1, 0}, false));
    ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Lesson, a, {0, 1, 0}, "x"}));
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Lesson, keep, {0, 1, 0}, false));
    ASSERT_TRUE(r.library->delete_lesson(a));
    EXPECT_FALSE(r.repo->get_progress(ItemKind::Lesson, a).value().has_value());
    EXPECT_TRUE(r.repo->list_bookmarks(ItemKind::Lesson, a).value().empty());
    EXPECT_TRUE(r.repo->get_progress(ItemKind::Lesson, keep).value().has_value());

    const auto s = r.session("S", 2);
    ASSERT_TRUE(r.repo->save_progress(ItemKind::Session, s, {1, 0, 0}, false));
    ASSERT_TRUE(r.repo->add_bookmark({ItemKind::Session, s, {0, 0, 0}, ""}));
    ASSERT_TRUE(r.repo->finish_session(s, SessionStatus::Cancelled, std::nullopt));
    ASSERT_TRUE(r.library->delete_session(s));
    EXPECT_FALSE(r.repo->get_progress(ItemKind::Session, s).value().has_value());
    EXPECT_TRUE(r.repo->list_bookmarks(ItemKind::Session, s).value().empty());
}

TEST(ListeningRoutes, ProgressRoundTripAndValidation) {
    Rig r;
    const auto a = r.lesson("A", 3);
    const auto path = "/api/v1/progress/lesson/" + a;
    auto got = json::parse(r.call(api::Method::Get, path).body);
    EXPECT_TRUE(got["progress"].is_null());
    const auto put = r.call(api::Method::Put, path, R"({"segment":2,"offset_ms":1500})");
    ASSERT_EQ(put.status, 200) << put.body;
    got = json::parse(r.call(api::Method::Get, path).body);
    EXPECT_EQ(got["progress"]["segment"], 2);
    EXPECT_EQ(got["progress"]["offset_ms"], 1500);
    EXPECT_EQ(got["progress"]["completed"], false);

    EXPECT_EQ(r.call(api::Method::Put, path, R"({"segment":3})").status, 400);        // beyond the last segment
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":1})").status, 400);           // lessons have one part
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"segment":-1})").status, 400);
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"segment":"a"})").status, 400);
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"completed":"yes"})").status, 400);
    EXPECT_EQ(r.call(api::Method::Put, path, "[]").status, 400);
    EXPECT_EQ(r.call(api::Method::Put, "/api/v1/progress/lesson/lsn_0000000000000000", "{}").status, 404);
    EXPECT_EQ(r.call(api::Method::Put, "/api/v1/progress/podcast/" + a, "{}").status, 404);  // id of another kind
    EXPECT_EQ(r.call(api::Method::Put, "/api/v1/progress/video/" + a, "{}").status, 404);
    ASSERT_EQ(r.call(api::Method::Put, path, R"({"segment":2,"completed":true})").status, 200);
    EXPECT_EQ(json::parse(r.call(api::Method::Get, path).body)["progress"]["completed"], true);
}

TEST(ListeningRoutes, BookmarksCreateListDelete) {
    Rig r;
    const auto a = r.lesson("A", 3);
    const auto made = r.call(api::Method::Post, "/api/v1/bookmarks",
                             json{{"kind", "lesson"}, {"id", a}, {"segment", 1}, {"offset_ms", 900}, {"note", "  check this  "}}.dump());
    ASSERT_EQ(made.status, 201) << made.body;
    const auto bm = json::parse(made.body);
    EXPECT_EQ(bm["note"], "check this");
    // The created reply has every field a list entry has (a web client rejected it when created_at was missing).
    const auto listed_first = json::parse(r.call(api::Method::Get, "/api/v1/bookmarks", "", {{"kind", "lesson"}, {"id", a}}).body)["bookmarks"][0];
    for (const auto& [key, value] : listed_first.items()) EXPECT_TRUE(bm.contains(key)) << "missing " << key;
    EXPECT_GT(bm["created_at"].get<std::int64_t>(), 0);
    const auto list = json::parse(r.call(api::Method::Get, "/api/v1/bookmarks", "", {{"kind", "lesson"}, {"id", a}}).body);
    ASSERT_EQ(list["bookmarks"].size(), 1U);
    EXPECT_EQ(list["bookmarks"][0]["segment"], 1);

    const auto post = [&](const json& body) { return r.call(api::Method::Post, "/api/v1/bookmarks", body.dump()).status; };
    EXPECT_EQ(post({{"kind", "lesson"}, {"id", a}, {"segment", 9}}), 400);
    EXPECT_EQ(post({{"kind", "lesson"}, {"id", a}, {"note", std::string(201, 'x')}}), 400);
    EXPECT_EQ(post({{"kind", "lesson"}, {"id", a}, {"note", 5}}), 400);
    EXPECT_EQ(post({{"kind", "radio"}, {"id", a}}), 400);
    EXPECT_EQ(post({{"id", a}}), 400);
    EXPECT_EQ(post({{"kind", "lesson"}, {"id", "lsn_0000000000000000"}}), 404);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/bookmarks").status, 400);

    const auto id = bm["id"].get<std::string>();
    EXPECT_EQ(r.call(api::Method::Delete, "/api/v1/bookmarks/" + id).status, 200);
    EXPECT_EQ(r.call(api::Method::Delete, "/api/v1/bookmarks/" + id).status, 404);
    EXPECT_EQ(r.call(api::Method::Delete, "/api/v1/bookmarks/nope").status, 404);
}

TEST(ListeningRoutes, LibraryEndpointListsSearchesAndRejectsBadQueries) {
    Rig r;
    const auto a = r.lesson("How batteries work", 2);
    r.lesson("Ohm's law", 2);
    ASSERT_EQ(r.call(api::Method::Put, "/api/v1/progress/lesson/" + a, R"({"segment":1})").status, 200);
    auto body = json::parse(r.call(api::Method::Get, "/api/v1/library", "", {{"q", " batter "}}).body);
    ASSERT_EQ(body["items"].size(), 1U);
    EXPECT_EQ(body["items"][0]["kind"], "lesson");
    EXPECT_EQ(body["items"][0]["progress"]["segment"], 1);
    EXPECT_EQ(body["items"][0]["duration_ms"], 2000);
    body = json::parse(r.call(api::Method::Get, "/api/v1/library", "", {{"filter", "in_progress"}}).body);
    EXPECT_EQ(body["items"].size(), 1U);
    EXPECT_EQ(json::parse(r.call(api::Method::Get, "/api/v1/library").body)["items"].size(), 2U);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/library", "", {{"kind", "radio"}}).status, 400);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/library", "", {{"filter", "done"}}).status, 400);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/library", "", {{"limit", "0"}}).status, 400);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/library", "", {{"offset", "-1"}}).status, 400);
    EXPECT_EQ(r.call(api::Method::Get, "/api/v1/library", "", {{"q", std::string(101, 'a')}}).status, 400);
}

TEST(ListeningRoutes, SessionProgressChecksThePartsLessons) {
    Rig r;
    const auto lesson = r.lesson("Part lesson", 2);
    const auto s = r.session("S", 2);
    ASSERT_TRUE(r.repo->set_part(s, 0, PartStatus::Ready, lesson));
    const auto path = "/api/v1/progress/session/" + s;
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":0,"segment":1,"offset_ms":10})").status, 200);
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":0,"segment":2})").status, 400);  // the part has two segments
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":1})").status, 200);             // not written yet: segment 0 is accepted
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":1,"segment":1})").status, 400);
    EXPECT_EQ(r.call(api::Method::Put, path, R"({"part":2})").status, 400);             // only two parts
}
