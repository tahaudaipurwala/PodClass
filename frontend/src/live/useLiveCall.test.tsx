import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LiveReply, LiveTurnInput } from "../api/types";
import type { Speaker } from "../voice/speaker";
import { useLiveCall, type CallSettings } from "./useLiveCall";

const reply = (say: string): LiveReply => ({ say, explain: "", correction: "", audioUrl: "/a.wav", durationMs: 1000, note: "", llmMs: 1, ttsMs: 1 });
const settings: CallSettings = { character: "arjun", language: "en", nativeLanguage: "en", level: "beginner", mode: "language", listenLanguage: null } as CallSettings;

function setup(progress = 0.5) {
  let finish: (() => void) | null = null;
  const speaker: Speaker = {
    play: vi.fn(() => new Promise<void>((r) => { finish = r; })),
    stop: vi.fn(() => { finish?.(); finish = null; }),
    level: () => 0,
    progress: () => progress,
  };
  const calls: LiveTurnInput[] = [];
  let release: (r: LiveReply) => void = () => undefined;
  const api = {
    liveTurn: vi.fn((input: LiveTurnInput) => {
      calls.push(input);
      if (calls.length === 1) return Promise.resolve(reply("Hello, I am Arjun. Tell me what you want to talk about today."));
      return new Promise<LiveReply>((r) => { release = r; });
    }),
    transcribe: vi.fn(),
  };
  return { speaker, api, calls, release: (r: LiveReply) => release(r) };
}

describe("useLiveCall: memory, mute and interruption", () => {
  it("muting while the AI is thinking keeps the call, the memory and the pending answer", async () => {
    const { api, speaker, calls, release } = setup();
    const { result } = renderHook(() => useLiveCall(api, speaker, {}));
    act(() => { void result.current.start(settings); });
    await waitFor(() => expect(result.current.phase).toBe("speaking"));
    await act(async () => { speaker.stop(); });
    await act(async () => { void result.current.type("do you like podcasts?"); });
    await waitFor(() => expect(result.current.phase).toBe("thinking"));
    act(() => result.current.toggleMute());
    expect(result.current.muted).toBe(true);
    expect(result.current.phase).toBe("thinking"); // nothing cancelled
    await act(async () => { release(reply("I do! They are great for learning.")); });
    await waitFor(() => expect(result.current.log.map((l) => l.text)).toContain("I do! They are great for learning."));
    expect(result.current.log).toHaveLength(3); // greeting, question, answer: nothing forgotten
    expect(calls[1]!.history).toHaveLength(1);
  });

  it("talking over the character stops the voice and keeps only the part that was heard", async () => {
    const { api, speaker } = setup(0.5);
    const { result } = renderHook(() => useLiveCall(api, speaker, {}));
    act(() => { void result.current.start(settings); });
    await waitFor(() => expect(result.current.phase).toBe("speaking"));
    act(() => result.current.bargeIn());
    expect(speaker.stop).toHaveBeenCalled();
    const said = result.current.log.at(-1)!.text;
    expect(said.endsWith("…")).toBe(true);
    expect(said.length).toBeLessThan("Hello, I am Arjun. Tell me what you want to talk about today.".length);
  });

  it("does not interrupt while muted", async () => {
    const { api, speaker } = setup(0.5);
    const { result } = renderHook(() => useLiveCall(api, speaker, {}));
    act(() => { void result.current.start(settings); });
    await waitFor(() => expect(result.current.phase).toBe("speaking"));
    act(() => result.current.toggleMute());
    act(() => result.current.bargeIn());
    expect(speaker.stop).not.toHaveBeenCalled();
  });
});
