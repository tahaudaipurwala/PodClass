import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LivePage } from "./LivePage";
import type { LiveReply, LiveTurnInput } from "../api/types";
import type { Speaker } from "../voice/speaker";
import type { RecorderContext } from "../voice/useRecorder";

const reply = (say: string, extra: Partial<LiveReply> = {}): LiveReply => ({
  say, explain: "", correction: "", audioUrl: "/api/v1/audio/abc.wav", durationMs: 1000, note: "", llmMs: 5, ttsMs: 5, ...extra,
});

function fakeSpeaker() {
  let finish: (() => void) | null = null;
  const speaker: Speaker & { played: string[] } = {
    played: [],
    play: vi.fn((url: string) => {
      speaker.played.push(url);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    }),
    stop: vi.fn(() => {
      finish?.();
      finish = null;
    }),
    level: () => 0.5,
  };
  return { speaker, endSound: () => { finish?.(); finish = null; } };
}

function fakeMic() {
  let push: ((c: Float32Array) => void) | null = null;
  const context: RecorderContext = {
    sampleRate: 16000,
    capture(_s, onChunk) {
      push = onChunk;
      return () => { push = null; };
    },
    close: async () => undefined,
  };
  const stream = { getTracks: () => [{ stop: () => undefined }] } as unknown as MediaStream;
  return {
    deps: { getUserMedia: async () => stream, createContext: () => context },
    talk: (seconds: number, loud: number) => push?.(new Float32Array(Math.floor(16000 * seconds)).fill(loud)),
  };
}

function setup(opts: { hears?: boolean } = {}) {
  const sound = fakeSpeaker();
  const mic = fakeMic();
  const api = {
    getLiveCharacters: vi.fn(async () => [
      { id: "mira", name: "Mira", tagline: "Warm" },
      { id: "zed", name: "Zed the robot", tagline: "Robot" },
    ]),
    getSpeechInput: vi.fn(async () => ({ available: opts.hears ?? true, languages: ["en", "hi"] })),
    transcribe: vi.fn(async () => ({ text: "I like apples", language: "en", duration_ms: 1000 })),
    getLanguages: vi.fn(async () => [
      { code: "en", name: "English", native_name: "English", region: "Europe", rtl: false, speech: true, has_voice_pack: true, note: "" },
      { code: "es", name: "Spanish", native_name: "Español", region: "Europe", rtl: false, speech: true, has_voice_pack: true, note: "" },
    ]),
    liveTurn: vi.fn(async (_input: LiveTurnInput): Promise<LiveReply> => reply("Hello, I am Mira!")),
  };
  render(<LivePage api={api} speaker={sound.speaker} recorderDeps={mic.deps} />);
  return { api, ...sound, mic };
}

describe("LivePage", () => {
  it("starts a call, greets, speaks, then listens and answers what was said", async () => {
    const { api, speaker, endSound, mic } = setup();
    await userEvent.click(await screen.findByRole("button", { name: /Start the call with Mira/ }));
    expect((await screen.findAllByText("Hello, I am Mira!")).length).toBeGreaterThan(0);
    expect(api.liveTurn.mock.calls[0]![0]).toMatchObject({ character: "mira", text: "", history: [], mode: "chat" });
    await waitFor(() => expect(speaker.played).toEqual(["/api/v1/audio/abc.wav"]));
    expect(screen.getByRole("status")).toHaveTextContent("is speaking");
    api.liveTurn.mockResolvedValueOnce(reply("Apples are great! Which colour?"));
    await act(async () => endSound());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Listening"));
    await act(async () => { mic.talk(1, 0.3); });
    await act(async () => { await new Promise((r) => setTimeout(r, 1900)); });  // the pause that ends the turn
    await waitFor(() => expect(api.transcribe).toHaveBeenCalled());
    await waitFor(() => expect(api.liveTurn).toHaveBeenCalledTimes(2));
    expect(api.liveTurn.mock.calls[1]![0]).toMatchObject({ text: "I like apples", history: [{ role: "character", text: "Hello, I am Mira!" }] });
    expect((await screen.findAllByText(/Apples are great/)).length).toBeGreaterThan(0);
  }, 15000);

  it("lets the student interrupt the character", async () => {
    const { speaker } = setup();
    await userEvent.click(await screen.findByRole("button", { name: /Start the call/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Interrupt" }));
    expect(speaker.stop).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Listening"));
  });

  it("types instead when the server cannot listen, and shows meanings and corrections in language mode", async () => {
    const { api, endSound } = setup({ hears: false });
    await userEvent.click(await screen.findByLabelText(/Practise a language/));
    await userEvent.selectOptions(screen.getByLabelText("Language to practise"), "es");
    expect(screen.getByText(/cannot listen in Spanish/)).toBeInTheDocument();
    api.liveTurn.mockResolvedValueOnce(reply("Hola, ¿cómo estás?", { explain: "Hello, how are you?" }));
    await userEvent.click(screen.getByRole("button", { name: /Start the call/ }));
    expect(await screen.findByText("Hello, how are you?")).toBeInTheDocument();
    expect(api.liveTurn.mock.calls[0]![0]).toMatchObject({ language: "es", mode: "language", level: "beginner" });
    await act(async () => endSound());
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("type below"));
    api.liveTurn.mockResolvedValueOnce(reply("¡Muy bien!", { correction: "Say 'estoy bien'." }));
    await userEvent.type(screen.getByLabelText("Type instead"), "yo soy bien");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Say 'estoy bien'/)).toBeInTheDocument();
    expect(api.liveTurn.mock.calls[1]![0]).toMatchObject({ text: "yo soy bien" });
  });

  it("shows a server problem and keeps the call going, and ends cleanly", async () => {
    const { api, speaker } = setup({ hears: false });
    api.liveTurn.mockRejectedValueOnce(new Error("The AI did not say anything. Try again."));
    await userEvent.click(await screen.findByRole("button", { name: /Start the call/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not say anything");
    await userEvent.click(screen.getByRole("button", { name: "End call" }));
    expect(speaker.stop).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: /Start the call/ })).toBeInTheDocument();
  });

  it("moves the mouth only while speaking", async () => {
    const { endSound } = setup();
    await userEvent.click(await screen.findByRole("button", { name: /Start the call/ }));
    await screen.findAllByText("Hello, I am Mira!");
    await userEvent.click(screen.getByRole("checkbox", { name: /character instead of the orb/ }));
    await waitFor(() => expect(Number(screen.getByTestId("avatar-mouth").getAttribute("ry"))).toBeGreaterThan(3));
    await act(async () => endSound());
    await waitFor(() => expect(screen.getByTestId("avatar-mouth").getAttribute("ry")).toBe("3"));
  });

  it("shows the words at once and keeps the text box usable while the voice is still being made", async () => {
    const { api, speaker } = setup();
    let release: (v: { audioUrl: string | null; durationMs: number; note: string; ttsMs: number }) => void = () => undefined;
    const liveSpeak = vi.fn(() => new Promise<{ audioUrl: string | null; durationMs: number; note: string; ttsMs: number }>((r) => { release = r; }));
    // a second render with the split voice route
    (api as unknown as { liveSpeak: typeof liveSpeak }).liveSpeak = liveSpeak;
    await userEvent.click(await screen.findByRole("button", { name: /Start the call with Mira/ }));
    expect((await screen.findAllByText("Hello, I am Mira!")).length).toBeGreaterThan(0); // words, before any voice
    expect(api.liveTurn.mock.calls[0]![0]).toMatchObject({ speak: false });
    const box = screen.getByRole("textbox", { name: /type instead/i });
    expect(box).toBeEnabled();
    await userEvent.type(box, "hello there");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.liveTurn).toHaveBeenCalledTimes(2));
    expect(api.liveTurn.mock.calls[1]![0]).toMatchObject({ text: "hello there" });
    release({ audioUrl: "/api/v1/audio/v.wav", durationMs: 1000, note: "", ttsMs: 5 });
    void speaker;
  });
});
