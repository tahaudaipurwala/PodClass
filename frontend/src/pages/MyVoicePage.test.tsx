import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MyVoicePage } from "./MyVoicePage";
import type { OwnVoicesState } from "../api/types";
import type { RecorderContext } from "../voice/useRecorder";

const base: OwnVoicesState = { addonReady: true, addonLanguages: ["en", "hi"], voices: [], maxPerPerson: 5 };

function fakeRecorder() {
  const stream = { getTracks: () => [{ stop: () => undefined }] } as unknown as MediaStream;
  const context: RecorderContext = {
    sampleRate: 16000,
    capture(_s, onChunk) {
      onChunk(new Float32Array(16000 * 2).fill(0.3));
      return () => undefined;
    },
    close: async () => undefined,
  };
  return { getUserMedia: async () => stream, createContext: () => context };
}

function setup(state: OwnVoicesState = base) {
  const api = {
    getOwnVoices: vi.fn(async () => state),
    getConsentStatement: vi.fn(async (n: string) => `I, ${n}, agree.`),
    createOwnVoice: vi.fn(async (i: { name: string; language: string }) => ({ id: "own-1", name: i.name, language: i.language, createdAt: 1, sampleMs: 12000 })),
    deleteOwnVoice: vi.fn(async () => undefined),
    ownVoiceSampleUrl: (id: string) => `/api/v1/own-voices/${id}/sample`,
  };
  render(<MyVoicePage api={api} recorderDeps={fakeRecorder()} />);
  return api;
}

describe("MyVoicePage", () => {
  it("needs both recordings and the agreement before it can create a voice", async () => {
    const api = setup();
    const create = await screen.findByRole("button", { name: "Create my voice" });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Your name"), "Asha");
    expect(await screen.findByText("I, Asha, agree.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Record sample" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Stop/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Record consent" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Stop/ }));
    expect(create).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await waitFor(() => expect(api.createOwnVoice).toHaveBeenCalled());
    expect(api.createOwnVoice.mock.calls[0]![0]).toMatchObject({ name: "Asha", language: "en", consentText: "I, Asha, agree.", referenceText: expect.stringContaining("quick brown fox") });
    expect(await screen.findByText(/Saved\./)).toBeInTheDocument();
  });

  it("lists voices, deletes one, and says when the add-on is not running", async () => {
    const api = setup({ ...base, addonReady: false, voices: [{ id: "own-9", name: "Ravi", language: "hi", createdAt: 1, sampleMs: 15000 }] });
    expect(await screen.findByText("Ravi")).toBeInTheDocument();
    expect(screen.getByText(/voice add-on is not running/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete Ravi" }));
    expect(api.deleteOwnVoice).toHaveBeenCalledWith("own-9");
  });

  it("stops offering new voices at the limit", async () => {
    const voices = Array.from({ length: 5 }, (_, i) => ({ id: `own-${i}`, name: `V${i}`, language: "en", createdAt: 1, sampleMs: 9000 }));
    setup({ ...base, voices });
    expect(await screen.findByText(/the most allowed/)).toBeInTheDocument();
  });
});
