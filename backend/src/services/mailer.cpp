#include "services/mailer.hpp"

#include <iostream>
#include <nlohmann/json.hpp>

#include "domain/error.hpp"

namespace podclass::services {

BrevoMailer::BrevoMailer(std::shared_ptr<providers::IHttpClient> http, BrevoConfig config)
    : http_(std::move(http)), config_(std::move(config)) {}

Result<void> BrevoMailer::send(const MailMessage& message) {
    using nlohmann::json;
    const json body = {{"sender", {{"name", config_.from_name}, {"email", config_.from_email}}},
                       {"to", json::array({json{{"email", message.to}}})},
                       {"subject", message.subject},
                       {"textContent", message.text}};
    providers::HttpRequest request;
    request.url = config_.url;
    request.headers = {{"api-key", config_.api_key}, {"content-type", "application/json"}, {"accept", "application/json"}};
    request.body = body.dump();
    request.timeout = std::chrono::seconds(20);
    auto response = http_->send(request, {});
    if (!response) return Error{ErrorCode::ProviderUnavailable, "the email service could not be reached"};
    if (response->status >= 200 && response->status < 300) return {};
    // Never echo the response: it can contain the account's details. The status is enough to diagnose.
    return Error{ErrorCode::ProviderUnavailable, "the email service refused the message (HTTP " + std::to_string(response->status) + ")"};
}

Result<void> ConsoleMailer::send(const MailMessage& message) {
    std::cout << "\n---- EMAIL (no mail service is set up, so it is shown here instead of being sent) ----\n"
              << "To: " << message.to << "\nSubject: " << message.subject << "\n\n"
              << message.text << "\n-------------------------------------------------------------------------\n"
              << std::flush;
    return {};
}

}  // namespace podclass::services
