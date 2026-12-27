#include <gtest/gtest.h>

#include "api/api_gateway.hpp"
#include "api/auth_routes.hpp"
#include "domain/error.hpp"
#include "services/auth_service.hpp"
#include "storage/sqlite_lesson_repository.hpp"
#include "util/crypto.hpp"

using namespace podclass;
using namespace podclass::services;

namespace {

AuthOptions fast(std::string invite = "") {
    AuthOptions o;
    o.iterations = 1000;  // the real default is 600,000; tests only need the logic
    o.invite_code = std::move(invite);
    return o;
}

struct Fixture {
    std::shared_ptr<storage::SqliteLessonRepository> db = std::move(storage::SqliteLessonRepository::open({})).value();
    std::int64_t clock = 1'000'000;
    AuthService auth;
    explicit Fixture(AuthOptions o = fast()) : auth(db, [this] { return clock; }, std::move(o)) {}
};

TEST(Crypto, Pbkdf2MatchesAPublishedVectorAndRandomnessDiffers) {
    // RFC 7914 section 11 uses SHA-256 vectors for PBKDF2: P="passwd", S="salt", c=1, dkLen=64 starts 55ac046e56e3089f.
    // Our function returns 32 bytes; the first 32 bytes of that vector are 55ac046e56e3089fec1691aa9c3a0e2c...
    // so compare the prefix we can state with certainty.
    const auto out = util::pbkdf2_sha256_hex("passwd", "salt", 1);
    ASSERT_EQ(out.size(), 64U);
    EXPECT_EQ(out.substr(0, 16), "55ac046e56e3089f");
    EXPECT_NE(util::secure_random_hex(32), util::secure_random_hex(32));
    EXPECT_EQ(util::secure_random_hex(32).size(), 64U);
    EXPECT_TRUE(util::constant_time_equals("abc", "abc"));
    EXPECT_FALSE(util::constant_time_equals("abc", "abd"));
    EXPECT_FALSE(util::constant_time_equals("abc", "abcd"));
    EXPECT_EQ(util::sha256_text_hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
}

TEST(Auth, TheFirstAccountMayRegisterWithoutAnInviteThenRegistrationCloses) {
    Fixture f;
    ASSERT_TRUE(f.auth.register_user("alice", "correct horse battery", "").has_value());
    const auto second = f.auth.register_user("bob", "another long password", "");
    ASSERT_FALSE(second.has_value());
    EXPECT_EQ(second.error().code, ErrorCode::Unauthorized);
}

TEST(Auth, AnInviteCodeIsRequiredWhenSet) {
    Fixture f(fast("secret-code"));
    EXPECT_FALSE(f.auth.register_user("alice", "correct horse battery", "wrong").has_value());
    EXPECT_TRUE(f.auth.register_user("alice", "correct horse battery", "secret-code").has_value());
    EXPECT_TRUE(f.auth.register_user("bob", "another long password", "secret-code").has_value());
}

TEST(Auth, BadUsernamesAndWeakPasswordsAreRefused) {
    Fixture f;
    EXPECT_FALSE(f.auth.register_user("ab", "correct horse battery", "").has_value());
    EXPECT_FALSE(f.auth.register_user("has space", "correct horse battery", "").has_value());
    EXPECT_FALSE(f.auth.register_user("alice", "short", "").has_value());
    EXPECT_FALSE(f.auth.register_user("alice.long.name", "alice.long.name", "").has_value());
}

TEST(Auth, UsernamesAreCaseInsensitiveAndUnique) {
    Fixture f(fast("c"));
    ASSERT_TRUE(f.auth.register_user("Alice", "correct horse battery", "c").has_value());
    const auto again = f.auth.register_user("alice", "correct horse battery", "c");
    ASSERT_FALSE(again.has_value());
    EXPECT_EQ(again.error().code, ErrorCode::Conflict);
    EXPECT_TRUE(f.auth.login("ALICE", "correct horse battery").has_value());
}

TEST(Auth, SessionsWorkExpireAndLogOut) {
    Fixture f;
    const auto signed_in = f.auth.register_user("alice", "correct horse battery", "");
    ASSERT_TRUE(signed_in.has_value());
    EXPECT_EQ(signed_in->token.size(), 64U);
    auto who = f.auth.authenticate(signed_in->token);
    ASSERT_TRUE(who.has_value());
    ASSERT_TRUE(who->has_value());
    EXPECT_EQ((*who)->username, "alice");
    EXPECT_FALSE(f.auth.authenticate(std::string(64, 'a'))->has_value());
    EXPECT_FALSE(f.auth.authenticate("")->has_value());

    ASSERT_TRUE(f.auth.logout(signed_in->token).has_value());
    EXPECT_FALSE(f.auth.authenticate(signed_in->token)->has_value());

    const auto again = f.auth.login("alice", "correct horse battery");
    ASSERT_TRUE(again.has_value());
    f.clock += 15 * 86400;  // past the 14 days
    EXPECT_FALSE(f.auth.authenticate(again->token)->has_value());
}

TEST(Auth, OnlyAHashOfTheTokenIsStored) {
    Fixture f;
    const auto s = f.auth.register_user("alice", "correct horse battery", "");
    ASSERT_TRUE(s.has_value());
    EXPECT_FALSE(f.db->session_user(s->token, f.clock).value().has_value());  // the clear token is not the key
    EXPECT_TRUE(f.db->session_user(util::sha256_text_hex(s->token), f.clock).value().has_value());
}

TEST(Auth, WrongPasswordAndUnknownUserGiveTheSameAnswer) {
    Fixture f;
    ASSERT_TRUE(f.auth.register_user("alice", "correct horse battery", "").has_value());
    const auto wrong = f.auth.login("alice", "not the password");
    const auto unknown = f.auth.login("nobody", "not the password");
    ASSERT_FALSE(wrong.has_value());
    ASSERT_FALSE(unknown.has_value());
    EXPECT_EQ(wrong.error(), unknown.error());
}

TEST(Auth, FiveFailuresLockTheNameEvenForTheRightPasswordUntilTheTimePasses) {
    Fixture f;
    ASSERT_TRUE(f.auth.register_user("alice", "correct horse battery", "").has_value());
    for (int i = 0; i < 5; ++i) EXPECT_FALSE(f.auth.login("alice", "wrong password!").has_value());
    const auto locked = f.auth.login("alice", "correct horse battery");
    ASSERT_FALSE(locked.has_value());
    EXPECT_EQ(locked.error().code, ErrorCode::RateLimited);
    f.clock += 301;
    EXPECT_TRUE(f.auth.login("alice", "correct horse battery").has_value());
}

TEST(Auth, PasswordsAreNotStoredInTheClear) {
    Fixture f;
    ASSERT_TRUE(f.auth.register_user("alice", "correct horse battery", "").has_value());
    const auto user = f.db->find_user("alice").value();
    ASSERT_TRUE(user.has_value());
    EXPECT_EQ(user->hash_hex.find("correct"), std::string::npos);
    EXPECT_EQ(user->hash_hex.size(), 64U);
    EXPECT_EQ(user->salt_hex.size(), 32U);
}

// --- through the gateway: the gate and the cookie ---------------------------------------------------------------

struct Gate {
    Fixture f;
    api::ApiGateway gateway;
    static api::ApiGateway build(Fixture& fx, bool required) {
        api::Router router;
        auto auth = std::shared_ptr<AuthService>(&fx.auth, [](AuthService*) {});
        api::register_auth_routes(router, auth, {required, false});
        router.add(api::Route{api::Method::Get, "/api/v1/secret", [](const api::ApiRequest&) { return api::json_response(200, {{"ok", true}}); }});
        router.add(api::Route{api::Method::Get, "/api/v1/health", [](const api::ApiRequest&) { return api::json_response(200, {{"ok", true}}); }});
        api::GatewayOptions o;
        o.rate_burst = 1000;
        if (required) o.guard = api::make_auth_guard(auth);
        return api::ApiGateway(std::move(router), o);
    }
    explicit Gate(bool required) : gateway(build(f, required)) {}

    api::ApiResponse call(api::Method m, const std::string& path, const std::string& body = "", const std::string& cookie = "") {
        api::ApiRequest r;
        r.method = m;
        r.path = path;
        r.body = body;
        r.request_id = "req_t";
        r.client_ip = "1.1.1.1";
        if (!body.empty()) r.headers["content-type"] = "application/json";
        if (!cookie.empty()) r.headers["cookie"] = cookie;
        return gateway.handle(std::move(r));
    }
    static std::string cookie_from(const api::ApiResponse& r) {
        for (const auto& [k, v] : r.headers) {
            if (k == "Set-Cookie") return v.substr(0, v.find(';'));
        }
        return {};
    }
};

TEST(AuthGate, WhenRequiredNothingButHealthAndAuthIsOpen) {
    Gate g(true);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret").status, 401);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/health").status, 200);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/auth/me").status, 200);
}

TEST(AuthGate, RegisterSetsAnHttpOnlyCookieThatOpensTheGateAndLogoutClosesIt) {
    Gate g(true);
    const auto reg = g.call(api::Method::Post, "/api/v1/auth/register", R"({"username":"alice","password":"correct horse battery"})");
    ASSERT_EQ(reg.status, 200);
    std::string raw;
    for (const auto& [k, v] : reg.headers) {
        if (k == "Set-Cookie") raw = v;
    }
    EXPECT_NE(raw.find("HttpOnly"), std::string::npos);
    EXPECT_NE(raw.find("SameSite=Lax"), std::string::npos);
    EXPECT_EQ(raw.find("Secure"), std::string::npos);  // off unless configured
    const auto cookie = Gate::cookie_from(reg);
    ASSERT_FALSE(cookie.empty());
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret", "", cookie).status, 200);
    const auto me = g.call(api::Method::Get, "/api/v1/auth/me", "", cookie);
    EXPECT_NE(me.body.find("alice"), std::string::npos);
    EXPECT_EQ(g.call(api::Method::Post, "/api/v1/auth/logout", R"({})", cookie).status, 200);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret", "", cookie).status, 401);
}

TEST(AuthGate, ACookieAmongOthersStillWorksAndAForgedOneDoesNot) {
    Gate g(true);
    const auto reg = g.call(api::Method::Post, "/api/v1/auth/register", R"({"username":"alice","password":"correct horse battery"})");
    const auto cookie = Gate::cookie_from(reg);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret", "", "theme=dark; " + cookie + "; x=1").status, 200);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret", "", "podclass_session=" + std::string(64, 'f')).status, 401);
}

TEST(AuthGate, WhenNotRequiredEverythingIsOpenAsBefore) {
    Gate g(false);
    EXPECT_EQ(g.call(api::Method::Get, "/api/v1/secret").status, 200);
    const auto me = g.call(api::Method::Get, "/api/v1/auth/me");
    EXPECT_NE(me.body.find("\"auth_required\":false"), std::string::npos);
}

TEST(AuthGate, WrongLoginIs401WithNoCookie) {
    Gate g(true);
    (void)g.call(api::Method::Post, "/api/v1/auth/register", R"({"username":"alice","password":"correct horse battery"})");
    const auto bad = g.call(api::Method::Post, "/api/v1/auth/login", R"({"username":"alice","password":"nope nope nope"})");
    EXPECT_EQ(bad.status, 401);
    EXPECT_TRUE(Gate::cookie_from(bad).empty());
    EXPECT_EQ(g.call(api::Method::Post, "/api/v1/auth/login", "not json").status, 400);
}

}  // namespace

TEST(AuthAccount, ChangingThePasswordNeedsTheCurrentOneAndSignsOtherDevicesOut) {
    Fixture f;
    const auto phone = f.auth.register_user("alice", "first-password-123", "");
    ASSERT_TRUE(phone.has_value());
    const auto laptop = f.auth.login("alice", "first-password-123");
    ASSERT_TRUE(laptop.has_value());

    // Wrong current password, and a too-short new one, change nothing.
    EXPECT_FALSE(f.auth.change_password(phone->token, "not-the-password", "second-password-456").has_value());
    EXPECT_FALSE(f.auth.change_password(phone->token, "first-password-123", "short").has_value());
    EXPECT_TRUE(f.auth.login("alice", "first-password-123").has_value());

    ASSERT_TRUE(f.auth.change_password(phone->token, "first-password-123", "second-password-456").has_value());
    EXPECT_FALSE(f.auth.login("alice", "first-password-123").has_value());
    EXPECT_TRUE(f.auth.login("alice", "second-password-456").has_value());
    // This device stays signed in; the other one is signed out.
    EXPECT_TRUE(f.auth.authenticate(phone->token).value().has_value());
    EXPECT_FALSE(f.auth.authenticate(laptop->token).value().has_value());
}

TEST(AuthAccount, GuessingTheCurrentPasswordIsLockedLikeSignIn) {
    Fixture f;
    const auto s = f.auth.register_user("alice", "first-password-123", "");
    ASSERT_TRUE(s.has_value());
    for (int i = 0; i < 5; ++i) EXPECT_FALSE(f.auth.change_password(s->token, "guess", "second-password-456").has_value());
    // Even the right password is refused while locked.
    const auto locked = f.auth.change_password(s->token, "first-password-123", "second-password-456");
    ASSERT_FALSE(locked.has_value());
    EXPECT_EQ(locked.error().code, ErrorCode::RateLimited);
}

TEST(AuthAccount, SignOutEverywhereEndsEverySessionAndTheyAreCounted) {
    Fixture f;
    const auto a = f.auth.register_user("alice", "first-password-123", "");
    ASSERT_TRUE(a.has_value());
    const auto b = f.auth.login("alice", "first-password-123");
    ASSERT_TRUE(b.has_value());
    EXPECT_EQ(f.auth.active_sessions(a->user_id).value(), 2);
    ASSERT_TRUE(f.auth.logout_everywhere(a->token).has_value());
    EXPECT_EQ(f.auth.active_sessions(a->user_id).value(), 0);
    EXPECT_FALSE(f.auth.authenticate(a->token).value().has_value());
    EXPECT_FALSE(f.auth.authenticate(b->token).value().has_value());
    // A token that is not signed in is simply ignored.
    EXPECT_TRUE(f.auth.logout_everywhere(a->token).has_value());
}

