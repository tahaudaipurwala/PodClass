#include <gtest/gtest.h>

#include "services/review_service.hpp"
#include "storage/sqlite_lesson_repository.hpp"

using namespace podclass;
using namespace podclass::storage;
using podclass::domain::Grade;

namespace {

struct Fixture {
    std::shared_ptr<SqliteLessonRepository> db = std::move(SqliteLessonRepository::open({})).value();
    std::int64_t clock = 1'000'000;
    services::ReviewService review{db, [this] { return clock; }};

    void lesson(const std::string& id, const std::string& title) {
        ASSERT_TRUE(db->create({id, "en", "undergraduate", ""}).has_value());
        ASSERT_TRUE(db->set_title(id, title).has_value());
        int i = 0;
        for (const auto kind : {SegmentKind::Introduction, SegmentKind::Definition, SegmentKind::WorkedExample, SegmentKind::Recap, SegmentKind::Quiz}) {
            StoredSegment s;
            s.index = i++;
            s.kind = kind;
            s.display_text = "text of " + std::string(to_string(kind));
            s.spoken_text = "spoken";
            ASSERT_TRUE(db->add_segment(id, s).has_value());
        }
    }
};

TEST(Review, CardsComeOnlyFromTeachingSegmentsAndAreMadeOnce) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    const auto first = f.review.make_cards("lsn_0000000000000001");
    ASSERT_TRUE(first.has_value());
    EXPECT_EQ(*first, 2);  // definition + worked example; not intro, recap or quiz
    EXPECT_EQ(*f.review.make_cards("lsn_0000000000000001"), 0);
    const auto due = f.review.due(10);
    ASSERT_TRUE(due.has_value());
    ASSERT_EQ(due->size(), 2U);
    EXPECT_NE((*due)[0].front.find("Ohm's law"), std::string::npos);
    EXPECT_EQ((*due)[0].back, "text of definition");
}

TEST(Review, UnknownLessonIsNotFound) {
    Fixture f;
    const auto r = f.review.make_cards("lsn_ffffffffffffffff");
    ASSERT_FALSE(r.has_value());
    EXPECT_EQ(r.error().code, ErrorCode::NotFound);
}

TEST(Review, GradingMovesTheCardOutOfTheDueListUntilItsTime) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    (void)f.review.make_cards("lsn_0000000000000001");
    const auto card = (*f.review.due(10))[0];
    const auto graded = f.review.grade(card.id, Grade::Good);
    ASSERT_TRUE(graded.has_value());
    EXPECT_EQ(graded->due_at, f.clock + 86400);
    EXPECT_GT(graded->p_known, 0.3);
    EXPECT_EQ(f.review.due(10)->size(), 1U);  // the other card only
    f.clock += 86400;
    EXPECT_EQ(f.review.due(10)->size(), 2U);  // a day later it is back
}

TEST(Review, ForgettingBringsTheCardBackInTenMinutesAndLowersKnowledge) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    (void)f.review.make_cards("lsn_0000000000000001");
    const auto card = (*f.review.due(10))[0];
    const auto graded = f.review.grade(card.id, Grade::Again);
    ASSERT_TRUE(graded.has_value());
    EXPECT_EQ(graded->due_at, f.clock + 600);
    EXPECT_EQ(graded->schedule.lapses, 1);
    EXPECT_LT(graded->p_known, 0.3);
}

TEST(Review, SummaryCountsDueAndMastered) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    (void)f.review.make_cards("lsn_0000000000000001");
    auto card = (*f.review.due(10))[0];
    for (int i = 0; i < 6; ++i) card = *f.review.grade(card.id, Grade::Easy);
    const auto s = f.review.summary();
    ASSERT_TRUE(s.has_value());
    EXPECT_EQ(s->total, 2);
    EXPECT_EQ(s->due, 1);
    EXPECT_EQ(s->mastered, 1);
    ASSERT_EQ(s->lessons.size(), 1U);
    EXPECT_EQ(s->lessons[0].title, "Ohm's law");
}

TEST(Review, DeletingTheLessonDeletesItsCards) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    (void)f.review.make_cards("lsn_0000000000000001");
    ASSERT_TRUE(f.db->remove("lsn_0000000000000001").has_value());
    EXPECT_EQ(f.review.summary()->total, 0);
    EXPECT_FALSE(f.review.grade("cpt_0000000000000000", Grade::Good).has_value());
}

}  // namespace

namespace {

TEST(Grounding, TheScoreIsStoredWithTheSegmentAndOldSegmentsReadAsUnchecked) {
    auto db = std::move(SqliteLessonRepository::open({})).value();
    ASSERT_TRUE(db->create({"lsn_0000000000000009", "en", "undergraduate", ""}).has_value());
    StoredSegment checked;
    checked.index = 0;
    checked.display_text = "a";
    checked.spoken_text = "a";
    checked.grounding = 0.75;
    StoredSegment unchecked;
    unchecked.index = 1;
    unchecked.display_text = "b";
    unchecked.spoken_text = "b";
    ASSERT_TRUE(db->add_segment("lsn_0000000000000009", checked).has_value());
    ASSERT_TRUE(db->add_segment("lsn_0000000000000009", unchecked).has_value());
    const auto lesson = db->get("lsn_0000000000000009");
    ASSERT_TRUE(lesson.has_value());
    EXPECT_NEAR(lesson->segments[0].grounding, 0.75, 1e-9);
    EXPECT_EQ(lesson->segments[1].grounding, -1.0);
}

}  // namespace

#include "api/review_routes.hpp"

namespace {

TEST(ReviewEpisode, BuildsNotesFromDueCardsAndStartsALesson) {
    Fixture f;
    f.lesson("lsn_0000000000000001", "Ohm's law");
    (void)f.review.make_cards("lsn_0000000000000001");
    std::string seen_notes;
    std::string seen_brief;
    api::Router router;
    api::register_review_routes(router, std::make_shared<services::ReviewService>(f.db, [&f] { return f.clock; }),
                                [&](const std::string& notes, const std::string& brief) -> Result<std::string> {
                                    seen_notes = notes;
                                    seen_brief = brief;
                                    return std::string("lsn_00000000000000aa");
                                });
    const auto found = router.find(api::Method::Post, "/api/v1/review/episode");
    ASSERT_EQ(found.kind, api::Lookup::Kind::Found);
    api::ApiRequest request;
    request.method = api::Method::Post;
    request.path = "/api/v1/review/episode";
    const auto response = found.route->handler(request);
    EXPECT_EQ(response.status, 202);
    EXPECT_NE(response.body.find("lsn_00000000000000aa"), std::string::npos);
    EXPECT_NE(seen_notes.find("text of definition"), std::string::npos);
    EXPECT_NE(seen_notes.find("text of worked_example"), std::string::npos);
    EXPECT_NE(seen_brief.find("SHORT spoken revision"), std::string::npos);
}

TEST(ReviewEpisode, NothingDueIsAConflictAndStartsNothing) {
    Fixture f;
    bool started = false;
    api::Router router;
    api::register_review_routes(router, std::make_shared<services::ReviewService>(f.db, [&f] { return f.clock; }),
                                [&](const std::string&, const std::string&) -> Result<std::string> {
                                    started = true;
                                    return std::string("lsn_x");
                                });
    const auto found = router.find(api::Method::Post, "/api/v1/review/episode");
    ASSERT_EQ(found.kind, api::Lookup::Kind::Found);
    api::ApiRequest request;
    request.method = api::Method::Post;
    EXPECT_EQ(found.route->handler(request).status, 409);
    EXPECT_FALSE(started);
}

}  // namespace
