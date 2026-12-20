#include "util/call_log.hpp"

#include <gtest/gtest.h>

#include <filesystem>

using namespace podclass::util;

TEST(CallLogUsage, CountsOnlySuccessfulCallsAndRemembersADailyLimit) {
    CallLog log;
    log.record("voice", "m-a", "ok", 10);
    log.record("voice", "m-a", "ok", 10);
    log.record("voice", "m-a", "HTTP 429", 10);  // refused calls are not counted
    log.record("language model", "m-b", "ok", 10);
    log.note_daily_limit("voice", "m-c", 10);
    const auto [day, usage] = log.today();
    EXPECT_EQ(day.size(), 10U);
    EXPECT_EQ(usage.at("voice|m-a").used, 2);
    EXPECT_EQ(usage.at("language model|m-b").used, 1);
    EXPECT_TRUE(usage.at("voice|m-c").exhausted);
    EXPECT_EQ(usage.at("voice|m-c").limit, 10);
}

TEST(CallLogUsage, SurvivesARestart) {
    const auto file = std::filesystem::temp_directory_path() / "podclass_usage_test.json";
    std::filesystem::remove(file);
    {
        CallLog first;
        first.persist_to(file);
        first.record("voice", "m", "ok", 1);
        first.record("voice", "m", "ok", 1);
    }
    CallLog second;
    second.persist_to(file);
    EXPECT_EQ(second.today().second.at("voice|m").used, 2);
    std::filesystem::remove(file);
}
