import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AgentPage } from "./AgentPage";
import type { AgentSnapshot } from "../api/types";

const ID = "agt_0123456789abcdef";

describe("AgentPage", () => {
  it("shows the trace and asks before a costly action, then continues after approval", async () => {
    const asking: AgentSnapshot = {
      id: ID,
      state: "awaiting_approval",
      events: [
        { kind: "user", text: "make a podcast" },
        { kind: "approval_request", text: "The agent wants to run create_podcast. Approve?" },
      ],
      pending: { kind: "approval_request", text: "The agent wants to run create_podcast. Approve?" },
    };
    const done: AgentSnapshot = {
      id: ID,
      state: "idle",
      events: [...asking.events, { kind: "tool_result", text: '{"podcast_id":"pod_1"}' }, { kind: "assistant", text: "Started your podcast." }],
      pending: null,
    };
    const api = {
      agentCreate: vi.fn(async () => ID),
      agentSend: vi.fn(async () => asking),
      agentDecide: vi.fn(async () => done),
    };
    render(<AgentPage api={api} />);
    await userEvent.type(screen.getByLabelText("Message"), "make a podcast");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("group", { name: /approval needed/i })).toBeInTheDocument();
    expect(api.agentDecide).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Started your podcast.")).toBeInTheDocument();
    expect(api.agentDecide).toHaveBeenCalledWith(ID, true);
    expect(screen.queryByRole("group", { name: /approval needed/i })).not.toBeInTheDocument();
  });

  it("shows an error when the server is down", async () => {
    const api = {
      agentCreate: vi.fn(async () => {
        throw new Error("The PodClass server is not running");
      }),
      agentSend: vi.fn(),
      agentDecide: vi.fn(),
    };
    render(<AgentPage api={api} />);
    await userEvent.type(screen.getByLabelText("Message"), "hi");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not running");
  });
});
