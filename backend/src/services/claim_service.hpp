// claim_service.hpp - "is this true?": lists the factual claims in a text and checks them against a SOURCE the person gives.
//
// With a source: each claim is judged supported / contradicted / not_found, and the model must give a word-for-word quote.
// THE SERVER CHECKS THAT THE QUOTE REALLY APPEARS IN THE SOURCE; if it does not, the verdict becomes not_found. This is the
// part that does not depend on trusting the model.
// Without a source: nothing can be verified (the server has no web access to facts), so every claim is "unchecked" and the
// note says what to look up. Honest limit: a quote that exists can still be taken out of context, and a model can miss a
// claim. The texts are untrusted data.
#pragma once

#include <memory>
#include <stop_token>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"

namespace podclass::services {

struct ClaimResult {
    std::string claim;
    std::string verdict;  // supported | contradicted | not_found | unchecked
    std::string quote;    // from the source, verified; "" when none
    std::string note;
};

class ClaimService {
public:
    static constexpr std::size_t kMaxText = 6000;
    static constexpr std::size_t kMaxSource = 12000;
    static constexpr std::size_t kMaxClaims = 10;

    explicit ClaimService(std::shared_ptr<providers::ILLMProvider> llm) : llm_(std::move(llm)) {}

    [[nodiscard]] Result<std::vector<ClaimResult>> check(const std::string& text, const std::string& source, const std::string& language,
                                                         std::stop_token token);

    // Does `quote` appear in `source`, ignoring case and runs of white space? (public for tests)
    [[nodiscard]] static bool quote_in_source(const std::string& quote, const std::string& source);

    // Turns the model's JSON into verified results (public for tests).
    [[nodiscard]] static std::vector<ClaimResult> verify(const nlohmann::json& raw, const std::string& source);

private:
    std::shared_ptr<providers::ILLMProvider> llm_;
};

}  // namespace podclass::services
