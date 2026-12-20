#include "api/ownership.hpp"

#include <gtest/gtest.h>

#include "api/api_gateway.hpp"
#include "storage/sqlite_lesson_repository.hpp"

using namespace podclass;
using namespace podclass::api;
using nlohmann::json;

namespace {

struct World {
    std::shared_ptr<storage::SqliteLessonRepository> db;
    std::unique_ptr<ApiGateway> gateway;
    int next = 0;
};

World make_world() {
    World w;
    auto opened = storage::SqliteLessonRepository::open({});
    EXPECT_TRUE(opened.has_value());
    w.db = std::move(opened).value();
    for (const char* name : {"usr_a", "usr_b"}) {
        storage::User u;
        u.id = name;
        u.username = name;
        u.salt_hex = "00";
        u.hash_hex = "00";
        u.iterations = 1;
        EXPECT_TRUE(w.db->create_user(u).has_value());
    }
    Router router;
    auto* counter = &w.next;
    router.add({Method::Post, "/api/v1/lessons", [counter](const ApiRequest&) {
                    return json_response(202, {{"id", "les_" + std::to_string(++*counter)}});
                }});
    router.add({Method::Get, "/api/v1/lessons/{id}",
                [](const ApiRequest& r) { return json_response(200, {{"id", r.path_params.at("id")}}); }});
    router.add({Method::Get, "/api/v1/lessons", [](const ApiRequest&) {
                    return json_response(200, {{"lessons", json::array({{{"id", "les_1"}}, {{"id", "les_2"}}, {{"id", "les_old"}}})}});
                }});
    router.add({Method::Get, "/api/v1/review/summary", [](const ApiRequest&) {
                    return json_response(200, {{"total", 9}, {"due", 9}, {"mastered", 9}, {"average_p_known", 0.5},
                                               {"lessons", json::array({{{"lesson_id", "les_1"}, {"cards", 2}, {"due", 1}, {"mastered", 1}, {"average_p_known", 0.5}},
                                                                        {{"lesson_id", "les_2"}, {"cards", 7}, {"due", 8}, {"mastered", 8}, {"average_p_known", 0.5}}})}});
                }});
    GatewayOptions options;
    options.rate_burst = 1000;
    options.identify = [](const ApiRequest& r) -> std::optional<std::string> {
        const auto u = r.header("x-test-user");
        return u.empty() ? std::nullopt : std::optional<std::string>(u);
    };
    options.ownership = w.db;
    w.gateway = std::make_unique<ApiGateway>(std::move(router), options);
    return w;
}

ApiResponse call(World& w, Method m, const std::string& path, const std::string& user) {
    ApiRequest r;
    r.method = m;
    r.path = path;
    r.client_ip = "1.1.1.1";
    r.request_id = "req_t";
    if (!user.empty()) r.headers["x-test-user"] = user;
    return w.gateway->handle(std::move(r));
}

TEST(Ownership, PeopleSeeOnlyTheirOwnItems) {
    auto w = make_world();
    EXPECT_EQ(call(w, Method::Post, "/api/v1/lessons", "usr_a").status, 202);  // les_1 -> a
    EXPECT_EQ(call(w, Method::Post, "/api/v1/lessons", "usr_b").status, 202);  // les_2 -> b
    EXPECT_EQ(call(w, Method::Get, "/api/v1/lessons/les_1", "usr_a").status, 200);
    EXPECT_EQ(call(w, Method::Get, "/api/v1/lessons/les_1", "usr_b").status, 404);  // not found, not "forbidden"
    EXPECT_EQ(call(w, Method::Get, "/api/v1/lessons/les_2", "usr_a").status, 404);
    EXPECT_EQ(call(w, Method::Get, "/api/v1/lessons/les_old", "usr_b").status, 200);  // made before accounts: visible

    const auto list = json::parse(call(w, Method::Get, "/api/v1/lessons", "usr_a").body);
    ASSERT_EQ(list["lessons"].size(), 2U);  // les_1 and the old one
    EXPECT_EQ(list["lessons"][0]["id"], "les_1");
    EXPECT_EQ(list["lessons"][1]["id"], "les_old");
}

TEST(Ownership, ReviewSummaryIsRecomputedForTheViewer) {
    auto w = make_world();
    call(w, Method::Post, "/api/v1/lessons", "usr_a");  // les_1
    call(w, Method::Post, "/api/v1/lessons", "usr_b");  // les_2
    const auto s = json::parse(call(w, Method::Get, "/api/v1/review/summary", "usr_a").body);
    EXPECT_EQ(s["total"], 2);
    EXPECT_EQ(s["due"], 1);
    EXPECT_EQ(s["mastered"], 1);
    EXPECT_EQ(s["lessons"].size(), 1U);
}

TEST(Ownership, WithoutASessionNothingIsFilteredHere) {
    // The auth guard (not the owner filter) is what refuses anonymous callers when sign-in is required.
    auto w = make_world();
    call(w, Method::Post, "/api/v1/lessons", "usr_a");
    EXPECT_EQ(call(w, Method::Get, "/api/v1/lessons/les_1", "").status, 200);
}

}  // namespace
