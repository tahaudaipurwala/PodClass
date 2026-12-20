import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SettingsPage } from "./SettingsPage";
import type { ServerStatus } from "../api/types";

const status: ServerStatus = {
  llm: { providers: ["gemini"], geminiModel: "m1", geminiKeySet: true, geminiKeyKind: "AQ", geminiKeyLength: 53, groqKeySet: false, timeoutSeconds: 120 },
  speech: { on: false, hindi: false, languages: [], cloud: false },
  listening: { on: true, hindi: false, languages: [] },
  photoReading: true,
};

describe("Settings usage card", () => {
  it("shows what is left of Google's daily allowance and what is used up", async () => {
    const api = {
      getStatus: async () => status,
      testLlm: async () => ({ ok: true, ms: 1, model: "m", error: null }),
      getUsage: async () => [
        { kind: "voice", model: "gemini-3.8-flash-tts", used: 10, limit: 10, exhausted: true },
        { kind: "voice", model: "gemini-3.1-flash-tts-preview", used: 3, limit: 10, exhausted: false },
      ],
    };
    render(<SettingsPage api={api} />);
    expect(await screen.findByText("used up")).toBeTruthy();
    expect(screen.getByText("7 left of 10")).toBeTruthy();
  });
});
