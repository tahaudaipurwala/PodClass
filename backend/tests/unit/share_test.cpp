#include "services/share_store.hpp"

#include <gtest/gtest.h>

#include <filesystem>
#include <fstream>

using namespace podclass::services;

namespace {
const std::string kLesson = "lsn_0123456789abcdef";
const std::string kOther = "lsn_fedcba9876543210";

std::filesystem::path temp_file(const char* name) {
    auto dir = std::filesystem::temp_directory_path() / ("podclass_share_" + std::string(name));
    std::filesystem::remove_all(dir);
    std::filesystem::create_directories(dir);
    return dir / "shares.json";
}
}  // namespace

TEST(Share, MakesAnUnguessableTokenAndReturnsTheSameOneAgain) {
    ShareStore store;
    const auto token = store.share(kLesson);
    EXPECT_TRUE(ShareStore::is_token(token));
    EXPECT_EQ(store.share(kLesson), token);
    EXPECT_NE(store.share(kOther), token);
    EXPECT_EQ(store.lesson_for(token), kLesson);
    EXPECT_EQ(store.token_for(kLesson), token);
}

TEST(Share, RevokingStopsTheLinkAtOnceAndANewLinkIsDifferent) {
    ShareStore store;
    const auto first = store.share(kLesson);
    EXPECT_TRUE(store.revoke(kLesson));
    EXPECT_FALSE(store.lesson_for(first).has_value());
    EXPECT_FALSE(store.revoke(kLesson));
    EXPECT_NE(store.share(kLesson), first);
}

TEST(Share, OnlyWellFormedTokensAndLessonIdsAreAccepted) {
    ShareStore store;
    EXPECT_TRUE(store.share("../etc/passwd").empty());
    EXPECT_TRUE(store.share("").empty());
    EXPECT_FALSE(store.lesson_for("shr_").has_value());
    EXPECT_FALSE(store.lesson_for("shr_0123456789abcdef0123456789ABCDEF").has_value());  // upper case is not issued
    EXPECT_FALSE(ShareStore::is_token("shr_0123456789abcdef0123456789abcdeg"));
    EXPECT_FALSE(ShareStore::is_token("tok_0123456789abcdef0123456789abcdef"));
}

TEST(Share, SurvivesARestartAndIgnoresDamagedEntries) {
    const auto file = temp_file("restart");
    std::string token;
    {
        ShareStore store(file);
        token = store.share(kLesson);
        ASSERT_FALSE(token.empty());
    }
    {
        ShareStore store(file);
        EXPECT_EQ(store.lesson_for(token), kLesson);
        EXPECT_TRUE(store.revoke(kLesson));
    }
    {
        ShareStore store(file);
        EXPECT_FALSE(store.lesson_for(token).has_value());
    }
    {
        std::ofstream(file) << R"({"shares":{"lsn_0123456789abcdef":"nonsense","bad":"shr_0123456789abcdef0123456789abcdef"}})";
        ShareStore store(file);
        EXPECT_FALSE(store.token_for(kLesson).has_value());
    }
    {
        std::ofstream(file) << "{not json";
        ShareStore store(file);
        EXPECT_FALSE(store.token_for(kLesson).has_value());
        EXPECT_FALSE(store.share(kLesson).empty());  // a damaged file does not stop new sharing
    }
}

TEST(Share, RefusesToShareWhenTheFileCannotBeWritten) {
    ShareStore store(std::filesystem::path("/nonexistent_dir_for_podclass/shares.json"));
    EXPECT_TRUE(store.share(kLesson).empty());
    EXPECT_FALSE(store.token_for(kLesson).has_value());
}
