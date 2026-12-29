// mailer.hpp - sends the few emails PodClass needs (today: the "forgot password" link).
//
// BrevoMailer sends through Brevo's HTTPS API (free plan: 300 emails a day; the sender address must be verified in
// Brevo). ConsoleMailer is the fallback when no mail service is configured: it prints the message in the server
// window so the owner can pass a reset link on by hand. Nothing here stores a message.
#pragma once

#include <memory>
#include <string>

#include "domain/result.hpp"
#include "providers/http_client.hpp"

namespace podclass::services {

struct MailMessage {
    std::string to;
    std::string subject;
    std::string text;  // plain text; the one link in it is the point of the message
};

class IMailer {
public:
    virtual ~IMailer() = default;
    virtual Result<void> send(const MailMessage& message) = 0;
    // True when messages really leave this computer (false for the console fallback).
    [[nodiscard]] virtual bool delivers() const = 0;

protected:
    IMailer() = default;
    IMailer(const IMailer&) = default;
    IMailer& operator=(const IMailer&) = default;
};

struct BrevoConfig {
    std::string api_key;
    std::string from_email;
    std::string from_name = "PodClass";
    std::string url = "https://api.brevo.com/v3/smtp/email";
};

class BrevoMailer final : public IMailer {
public:
    BrevoMailer(std::shared_ptr<providers::IHttpClient> http, BrevoConfig config);
    Result<void> send(const MailMessage& message) override;
    [[nodiscard]] bool delivers() const override { return true; }

private:
    std::shared_ptr<providers::IHttpClient> http_;
    BrevoConfig config_;
};

class ConsoleMailer final : public IMailer {
public:
    Result<void> send(const MailMessage& message) override;
    [[nodiscard]] bool delivers() const override { return false; }
};

}  // namespace podclass::services
