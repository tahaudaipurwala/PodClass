#include "domain/mastery.hpp"

#include <gtest/gtest.h>

#include <cmath>

using namespace podclass::domain;

TEST(Mastery, FirstGoodReviewIsOneDayThenSixThenGrowsByEase) {
    Schedule s;
    auto r = schedule(s, Grade::Good);
    EXPECT_EQ(r.schedule.interval_days, 1);
    EXPECT_EQ(r.due_in_seconds, 86400);
    r = schedule(r.schedule, Grade::Good);
    EXPECT_EQ(r.schedule.interval_days, 6);
    const double ease = r.schedule.ease;
    r = schedule(r.schedule, Grade::Good);
    EXPECT_EQ(r.schedule.interval_days, static_cast<int>(std::lround(6 * ease)));
    EXPECT_EQ(r.schedule.reps, 3);
}

TEST(Mastery, EaseFollowsSm2AndNeverDropsBelow1_3) {
    // SM-2: Good (q=4) leaves ease unchanged, Easy (q=5) adds 0.1, Hard (q=3) subtracts 0.14.
    EXPECT_NEAR(schedule({}, Grade::Good).schedule.ease, 2.5, 1e-9);
    EXPECT_NEAR(schedule({}, Grade::Easy).schedule.ease, 2.6, 1e-9);
    EXPECT_NEAR(schedule({}, Grade::Hard).schedule.ease, 2.36, 1e-9);
    Schedule s;
    for (int i = 0; i < 40; ++i) s = schedule(s, Grade::Again).schedule;
    EXPECT_NEAR(s.ease, 1.3, 1e-9);
}

TEST(Mastery, AgainResetsAndCountsALapse) {
    Schedule s;
    for (int i = 0; i < 4; ++i) s = schedule(s, Grade::Good).schedule;
    const auto r = schedule(s, Grade::Again);
    EXPECT_EQ(r.schedule.reps, 0);
    EXPECT_EQ(r.schedule.interval_days, 0);
    EXPECT_EQ(r.schedule.lapses, 1);
    EXPECT_EQ(r.due_in_seconds, 600);
}

TEST(Mastery, EasyIsLongerThanGoodAndHardShorter) {
    Schedule s;
    s = schedule(s, Grade::Good).schedule;
    s = schedule(s, Grade::Good).schedule;  // 6 days, reps 2
    EXPECT_GT(schedule(s, Grade::Easy).schedule.interval_days, schedule(s, Grade::Good).schedule.interval_days);
    EXPECT_LT(schedule(s, Grade::Hard).schedule.interval_days, schedule(s, Grade::Good).schedule.interval_days);
}

TEST(Mastery, IntervalIsCappedAtAYear) {
    Schedule s;
    s.reps = 10;
    s.interval_days = 300;
    s.ease = 2.8;
    EXPECT_EQ(schedule(s, Grade::Easy).schedule.interval_days, 365);
}

TEST(Mastery, KnowledgeMovesTheRightWayAndStaysInRange) {
    // Hand-computed from the formulas: p=0.3, correct: 0.3*0.9 / (0.3*0.9 + 0.7*0.2) = 0.27/0.41 = 0.65854;
    // then + (1-0.65854)*0.15 = 0.70976.
    EXPECT_NEAR(update_knowledge(0.3, Grade::Good), 0.70976, 1e-4);
    // wrong: 0.3*0.1 / (0.3*0.1 + 0.7*0.8) = 0.03/0.59 = 0.050847; + (1-0.050847)*0.15 = 0.19322.
    EXPECT_NEAR(update_knowledge(0.3, Grade::Again), 0.19322, 1e-4);
    for (const double p : {0.0, 0.5, 1.0}) {
        for (const auto g : {Grade::Again, Grade::Hard, Grade::Good, Grade::Easy}) {
            const double u = update_knowledge(p, g);
            EXPECT_GE(u, 0.0);
            EXPECT_LE(u, 1.0);
        }
    }
    EXPECT_GT(update_knowledge(0.5, Grade::Good), 0.5);
    EXPECT_LT(update_knowledge(0.9, Grade::Again), 0.9);
}

TEST(Mastery, GradeNamesRoundTrip) {
    for (const auto g : {Grade::Again, Grade::Hard, Grade::Good, Grade::Easy}) EXPECT_EQ(grade_from_string(to_string(g)), g);
    EXPECT_FALSE(grade_from_string("perfect").has_value());
}
