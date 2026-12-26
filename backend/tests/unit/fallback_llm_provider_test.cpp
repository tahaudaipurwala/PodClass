#include "providers/fallback_llm_provider.hpp"

#include <gtest/gtest.h>

#include <atomic>
#include <chrono>
#include <memory>
#include <thread>

#include "fakes/fake_llm_provider.hpp"

namespace {

using namespace podclass;
using podclass::providers::FallbackLlmProvider;
using podclass::testing::FakeLlmProvider;

struct Chain : ::testing::Test {
    std::shared_ptr<FakeLlmProvider> first = std::make_shared<FakeLlmProvider>();
    std::shared_ptr<FakeLlmProvider> second = std::make_shared<FakeLlmProvider>();
    providers::LlmRequest req;
    FallbackLlmProvider make() { return FallbackLlmProvider({first, second}); }
};

TEST_F(Chain, FirstProviderAnswersSecondIsUntouched) {
    first->push_text("one");
    auto chain = make();
    EXPECT_EQ(chain.complete(req, {})->text, "one");
    EXPECT_TRUE(second->requests.empty());
    EXPECT_EQ(chain.last_used(), "fake");
}

TEST_F(Chain, RateLimitedFallsThroughToNext) {
    first->push_error(Error{ErrorCode::RateLimited, "429"});
    second->push_text("two");
    auto chain = make();
    EXPECT_EQ(chain.complete(req, {})->text, "two");
    EXPECT_EQ(first->requests.size(), 1U);
}

TEST_F(Chain, UnavailableAndTimeoutAlsoFallThrough) {
    first->push_error(Error{ErrorCode::ProviderUnavailable, "down"});
    second->push_text("ok");
    EXPECT_TRUE(make().complete(req, {}));
    first->push_error(Error{ErrorCode::Timeout, "slow"});
    second->push_text("ok");
    EXPECT_TRUE(make().complete(req, {}));
}

TEST_F(Chain, ARejectedOrUnusableAnswerRollsToTheNextProvider) {
    // e.g. Groq answers HTTP 400 "failed_generation" for a strict JSON schema: the local model or Gemini should take over.
    for (auto code : {ErrorCode::InvalidArgument, ErrorCode::ParseError}) {
        first->push_error(Error{code, "groq HTTP 400: request rejected"});
        second->push_text("from the next provider");
        const auto r = make().complete(req, {});
        ASSERT_TRUE(r);
        EXPECT_EQ(r->text, "from the next provider");
    }
}

TEST_F(Chain, EveryoneRejectingReportsAProviderProblemNotABadRequest) {
    first->push_error(Error{ErrorCode::InvalidArgument, "a"});
    second->push_error(Error{ErrorCode::InvalidArgument, "b"});
    const auto r = make().complete(req, {});
    ASSERT_FALSE(r);
    EXPECT_EQ(r.error().code, ErrorCode::ProviderUnavailable);
    EXPECT_NE(r.error().message.find("a"), std::string::npos);
}

TEST_F(Chain, OtherErrorsStopTheChain) {
    for (auto code : {ErrorCode::ContentBlocked, ErrorCode::Cancelled}) {
        first->push_error(Error{code, "x"});
        const auto r = make().complete(req, {});
        ASSERT_FALSE(r);
        EXPECT_EQ(r.error().code, code);
    }
    EXPECT_TRUE(second->requests.empty());
}

TEST_F(Chain, AllFailingReportsEveryProvider) {
    first->push_error(Error{ErrorCode::RateLimited, "quota gone"});
    second->push_error(Error{ErrorCode::Timeout, "too slow"});
    const auto r = make().complete(req, {});
    ASSERT_FALSE(r);
    EXPECT_EQ(r.error().code, ErrorCode::Timeout);  // the last failure's code
    EXPECT_NE(r.error().message.find("quota gone"), std::string::npos);
    EXPECT_NE(r.error().message.find("too slow"), std::string::npos);
}

TEST_F(Chain, EmptyChainAndCancellation) {
    EXPECT_EQ(FallbackLlmProvider({}).complete(req, {}).error().code,
              ErrorCode::ProviderUnavailable);
    first->push_error(Error{ErrorCode::RateLimited, "429"});
    std::stop_source src;
    src.request_stop();
    EXPECT_EQ(make().complete(req, src.get_token()).error().code, ErrorCode::Cancelled);
}

}  // namespace

namespace {

// A provider that answers after a delay, or earlier if it is cancelled.
class SlowProvider final : public podclass::providers::ILLMProvider {
public:
    SlowProvider(std::string name, std::chrono::milliseconds delay, bool ok) : name_(std::move(name)), delay_(delay), ok_(ok) {}
    std::string_view name() const noexcept override { return name_; }
    podclass::Result<podclass::providers::LlmResponse> complete(const podclass::providers::LlmRequest&, std::stop_token token) override {
        ++calls;
        const auto end = std::chrono::steady_clock::now() + delay_;
        while (std::chrono::steady_clock::now() < end) {
            if (token.stop_requested()) return podclass::Error{podclass::ErrorCode::Cancelled, "stopped"};
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
        if (!ok_) return podclass::Error{podclass::ErrorCode::RateLimited, name_ + " quota"};
        podclass::providers::LlmResponse r;
        r.text = name_;
        r.model = name_;
        return r;
    }
    std::atomic<int> calls{0};

private:
    std::string name_;
    std::chrono::milliseconds delay_;
    bool ok_;
};

using namespace std::chrono_literals;

TEST(Hedging, SlowFirstProviderIsOvertakenBySecond) {
    auto slow = std::make_shared<SlowProvider>("slow", 2000ms, true);
    auto quick = std::make_shared<SlowProvider>("quick", 20ms, true);
    podclass::providers::FallbackOptions options;
    options.hedge_quick = 100ms;
    options.hedge_long = 100ms;
    podclass::providers::FallbackLlmProvider chain({slow, quick}, options);
    const auto t0 = std::chrono::steady_clock::now();
    const auto r = chain.complete({}, {});
    const auto took = std::chrono::steady_clock::now() - t0;
    ASSERT_TRUE(r);
    EXPECT_EQ(r->text, "quick");
    EXPECT_LT(took, 1000ms);  // did not wait for the slow one
}

TEST(Cooldown, AFailedProviderIsSkippedNextTime) {
    auto bad = std::make_shared<SlowProvider>("bad", 1ms, false);
    auto good = std::make_shared<SlowProvider>("good", 1ms, true);
    podclass::providers::FallbackLlmProvider chain({bad, good});
    ASSERT_TRUE(chain.complete({}, {}));
    EXPECT_EQ(bad->calls, 1);
    ASSERT_TRUE(chain.complete({}, {}));
    EXPECT_EQ(bad->calls, 1);  // cooling down: not asked again
    const auto health = chain.health();
    ASSERT_EQ(health.size(), 2U);
    EXPECT_FALSE(health[0].ready);
    EXPECT_TRUE(health[1].ready);
}

TEST(Cooldown, WhenEveryoneIsCoolingTheyAreStillTried) {
    auto a = std::make_shared<SlowProvider>("a", 1ms, false);
    podclass::providers::FallbackLlmProvider chain({a});
    EXPECT_FALSE(chain.complete({}, {}));
    EXPECT_FALSE(chain.complete({}, {}));
    EXPECT_EQ(a->calls, 2);
}

}  // namespace
