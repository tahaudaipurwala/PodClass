// agent_service.hpp - the PodClass Agent: a tool-using assistant that works across the app.
//
// The model never touches anything itself. Each turn it either answers or asks for ONE tool from a fixed list.
// Tools that cost model quota (making a lesson or a podcast) wait for the person's approval first. Everything the
// agent did is kept as a visible list of events. Tool results can contain text from the person's notes, so they
// are untrusted data: wrapped, tag-neutralised, and unable to add tools or skip approval.
#pragma once

#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "domain/result.hpp"
#include "providers/llm_provider.hpp"

namespace podclass::services {

// What the agent can do. The real implementation calls the lesson, podcast and library services.
class IAgentToolbox {
public:
    virtual ~IAgentToolbox() = default;
    virtual nlohmann::json get_status() = 0;
    virtual nlohmann::json list_lessons(int limit) = 0;
    virtual nlohmann::json find_lessons(const std::string& query) = 0;
    virtual Result<nlohmann::json> create_lesson(const std::string& notes, const std::string& language,
                                                 const std::string& level) = 0;
    virtual Result<nlohmann::json> create_podcast(const std::string& notes, const std::string& language,
                                                  int hosts, int minutes) = 0;
};

struct AgentEvent {
    std::string kind;  // user | assistant | tool_call | tool_result | approval_request | approval_decision
    std::string text;  // what to show
    nlohmann::json data = nullptr;
};

struct AgentSnapshot {
    std::string id;
    std::string state;  // idle | awaiting_approval
    std::vector<AgentEvent> events;
    std::optional<AgentEvent> pending;  // the action waiting for a decision
};

struct AgentOptions {
    int max_steps = 6;              // tool calls in one turn
    std::size_t max_conversations = 50;
    std::size_t max_events = 120;   // per conversation
    std::size_t max_text = 4000;    // one user message
    std::size_t max_result = 3000;  // one tool result shown to the model
};

class AgentService {
public:
    AgentService(std::shared_ptr<providers::ILLMProvider> llm, std::shared_ptr<IAgentToolbox> tools,
                 AgentOptions options = {});

    [[nodiscard]] Result<std::string> create();
    [[nodiscard]] Result<AgentSnapshot> get(const std::string& id) const;
    // One person message; runs the agent until it answers, asks for approval, or hits the step limit.
    [[nodiscard]] Result<AgentSnapshot> send(const std::string& id, const std::string& text, std::stop_token stop);
    // Approve or reject the waiting action, then let the agent continue.
    [[nodiscard]] Result<AgentSnapshot> decide(const std::string& id, bool approve, std::stop_token stop);

    // Exposed for tests and the tool list shown in the UI.
    [[nodiscard]] static nlohmann::json tool_catalogue();
    [[nodiscard]] static bool needs_approval(const std::string& tool);

private:
    struct Conversation {
        std::vector<AgentEvent> events;
        std::optional<AgentEvent> pending;
    };
    AgentSnapshot snapshot(const std::string& id, const Conversation& c) const;
    Result<void> run(Conversation& c, std::stop_token stop);
    nlohmann::json execute(const std::string& tool, const nlohmann::json& args, bool& failed);
    std::string transcript(const Conversation& c) const;

    std::shared_ptr<providers::ILLMProvider> llm_;
    std::shared_ptr<IAgentToolbox> tools_;
    AgentOptions options_;
    mutable std::mutex mutex_;
    std::map<std::string, Conversation> conversations_;
    std::vector<std::string> order_;
};

}  // namespace podclass::services
