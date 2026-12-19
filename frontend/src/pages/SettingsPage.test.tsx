import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { SettingsPage } from "./SettingsPage";
import type { ServerStatus } from "../api/types";

const status: ServerStatus = {
  llm: { providers: ["gemini"], geminiModel: "m1", geminiKeySet: true, geminiKeyKind: "AQ", geminiKeyLength: 53, groqKeySet: false, timeoutSeconds: 120 },
  speech: { on: false, hindi: false, languages: [], cloud: false },
  listening: { on: true, hindi: false, languages: [] },
  photoReading: true,
};

describe("SettingsPage", () => {
  it("shows what is on and off without any key", async () => {
    render(<SettingsPage api={{ getStatus: async () => status, testLlm: async () => ({ ok: true, ms: 5, model: "m1", error: null }) }} />);
    expect(await screen.findByText(/key set \(new AQ. format, 53 characters\), model m1/)).toBeInTheDocument();
    expect(screen.getByText(/run scripts\/setup-speech.ps1/)).toBeInTheDocument();
  });

  it("reports a failed model test with the reason", async () => {
    render(
      <SettingsPage
        api={{ getStatus: async () => status, testLlm: async () => ({ ok: false, ms: 120000, model: null, error: "no response before the read timeout" }) }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: /test the language model/i }));
    expect(await screen.findByText(/no response before the read timeout/)).toBeInTheDocument();
  });

  it("explains when the server is unreachable", async () => {
    render(
      <SettingsPage
        api={{
          getStatus: async () => {
            throw new Error("The PodClass server is not running");
          },
          testLlm: async () => ({ ok: false, ms: 0, model: null, error: null }),
        }}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("not running");
  });
});
