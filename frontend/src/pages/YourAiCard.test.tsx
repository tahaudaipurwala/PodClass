import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { YourAiCard } from "./YourAiCard";
import type { ConnectionInfo, LlmTestResult } from "../api/types";

const empty: ConnectionInfo = { configured: false, kind: "openai", baseUrl: "", model: "", keySet: false, canEdit: true, active: "" };

function setup(initial: ConnectionInfo = empty) {
  const api = {
    getConnection: vi.fn(async () => initial),
    saveConnection: vi.fn(async (i) => ({ ...initial, configured: true, kind: i.kind, baseUrl: i.baseUrl, model: i.model, keySet: true, active: "your-ai" })),
    removeConnection: vi.fn(async () => empty),
    testConnection: vi.fn(async (): Promise<LlmTestResult> => ({ ok: true, ms: 800, model: "llama3.2", error: null })),
  };
  render(<YourAiCard api={api} />);
  return api;
}

describe("YourAiCard", () => {
  it("connects a local Ollama model without a key and never shows a saved key", async () => {
    const api = setup();
    await userEvent.selectOptions(await screen.findByLabelText("Service"), "ollama");
    expect(screen.getByLabelText("Address")).toHaveValue("http://localhost:11434/v1");
    expect(screen.getByLabelText("Model")).toHaveValue("llama3.2");
    await userEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText(/It answered in 0.8 s/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save and use" }));
    expect(api.saveConnection).toHaveBeenCalledWith({ kind: "openai", baseUrl: "http://localhost:11434/v1", model: "llama3.2", apiKey: "" });
    expect(await screen.findByText(/Saved\. PodClass now uses this AI first/)).toBeInTheDocument();
    expect((screen.getByLabelText(/^Key/) as HTMLInputElement).type).toBe("password");
    expect(screen.getByLabelText(/^Key/)).toHaveValue("");
  });

  it("explains a refused test in the person's words", async () => {
    const api = setup();
    api.testConnection.mockResolvedValueOnce({ ok: false, ms: 5, model: null, error: "your-ai HTTP 401: API key missing, invalid or not permitted" });
    await userEvent.click(await screen.findByRole("button", { name: "Test connection" }));
    expect(await screen.findByText(/HTTP 401/)).toBeInTheDocument();
  });

  it("is read-only for people who are not the admin", async () => {
    setup({ ...empty, canEdit: false, active: "your-ai" });
    expect(await screen.findByText(/Only the server's admin account/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save and use" })).toBeNull();
  });
});
