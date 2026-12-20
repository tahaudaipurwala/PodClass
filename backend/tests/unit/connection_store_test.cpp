#include <gtest/gtest.h>

#include <filesystem>
#include <fstream>
#include <sstream>

#include "app/connection_store.hpp"
#include "util/secret_box.hpp"

using namespace podclass;

TEST(SecretBox, RoundTripsAndRejectsTampering) {
    const auto sealed = util::seal_secret("sk-abc123", "passphrase");
    EXPECT_EQ(sealed.find("sk-abc123"), std::string::npos);
    EXPECT_EQ(util::open_secret(sealed, "passphrase").value_or(""), "sk-abc123");
    EXPECT_FALSE(util::open_secret(sealed, "other passphrase").has_value());
    auto broken = sealed;
    broken[broken.size() / 2] = broken[broken.size() / 2] == 'A' ? 'B' : 'A';
    EXPECT_FALSE(util::open_secret(broken, "passphrase").has_value());
    EXPECT_NE(util::seal_secret("sk-abc123", "passphrase"), sealed);  // a fresh nonce every time
}

TEST(ConnectionStore, KeepsTheKeyEncryptedOnDiskAndForgetsOnClear) {
    const auto dir = std::filesystem::temp_directory_path() / "podclass_conn_test";
    std::filesystem::remove_all(dir);
    std::filesystem::create_directories(dir);
    app::CustomConnection c;
    c.kind = "openai";
    c.base_url = "http://localhost:11434/v1";
    c.model = "llama3.2";
    c.api_key = "sk-very-secret-key-1234567890";
    {
        app::ConnectionStore store(dir, "");
        EXPECT_FALSE(store.load().has_value());
        ASSERT_TRUE(store.save(c));
    }
    std::ifstream in(dir / "connection.json");
    std::stringstream text;
    text << in.rdbuf();
    EXPECT_EQ(text.str().find("very-secret"), std::string::npos);
    app::ConnectionStore again(dir, "");  // the random passphrase file is read back
    const auto loaded = again.load();
    ASSERT_TRUE(loaded.has_value());
    EXPECT_EQ(loaded->api_key, c.api_key);
    EXPECT_EQ(loaded->model, "llama3.2");
    again.clear();
    EXPECT_FALSE(again.load().has_value());
    std::filesystem::remove_all(dir);
}
