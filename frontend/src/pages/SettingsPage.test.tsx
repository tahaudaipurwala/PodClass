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
    await userEvent.click(await screen.findByRole("button", { name: /quick test/i }));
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

describe("Check everything", () => {
  it("runs every step in order and explains a failure in plain words", async () => {
    const calls: string[] = [];
    const diagnose = async (step: string) => {
      calls.push(step);
      return step === "long"
        ? { step, ok: false, ms: 75000, detail: "no response before the read timeout", hint: "Google did not answer in time." }
        : { step, ok: true, ms: 800, detail: "fine", hint: "" };
    };
    render(<SettingsPage api={{ getStatus: async () => status, testLlm: async () => ({ ok: true, ms: 5, model: "m", error: null }), diagnose }} />);
    await userEvent.click(await screen.findByRole("button", { name: /check everything/i }));
    await screen.findByText(/Google did not answer in time/);
    expect(calls).toEqual(["key", "quick", "long", "json", "lesson", "podcast", "voice", "cloudvoice"]);
    expect(screen.getByRole("button", { name: /copy report/i })).toBeInTheDocument();
  });
});
