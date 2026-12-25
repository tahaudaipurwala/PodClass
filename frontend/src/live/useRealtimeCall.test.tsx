import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AudioIO } from "./realtimeAudio";
import { truncateToHeard, useRealtimeCall, type RealtimeSettings, type SocketLike } from "./useRealtimeCall";

class FakeSocket implements SocketLike {
  binaryType = "blob";
  readyState = 0;
  sent: (string | ArrayBufferLike | ArrayBufferView)[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  closed = false;
  send(d: string | ArrayBufferLike | ArrayBufferView) { this.sent.push(d); }
  close() { this.closed = true; this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.({}); }
  json(o: object) { this.onmessage?.({ data: JSON.stringify(o) }); }
  bin(n = 4800) { this.onmessage?.({ data: new ArrayBuffer(n) }); }
  msgs() { return this.sent.filter((x): x is string => typeof x === "string").map((x) => JSON.parse(x) as { type: string; text?: string }); }
  frames() { return this.sent.filter((x) => typeof x !== "string").length; }
}

function fakeAudio() {
  const st = { played: 0, playing: false, micOn: true, frameCb: null as null | ((b: ArrayBuffer) => void), mic: 0, flushes: 0, closed: false, playedSec: 0, queuedSec: 0 };
  const io: AudioIO = {
    startMic: async (cb) => { st.frameCb = cb; },
    setMicEnabled: (on) => { st.micOn = on; },
    play: () => { st.played++; st.playing = true; },
    flush: () => { st.flushes++; st.playing = false; return { playedSec: st.playedSec, queuedSec: st.queuedSec }; },
    isPlaying: () => st.playing,
    micLevel: () => st.mic,
    outLevel: () => 0,
    resume: async () => undefined,
    close: () => { st.closed = true; },
  };
  return { io, st };
}

const SETTINGS: RealtimeSettings = { character: "zed", language: "en", nativeLanguage: "en", mode: "chat", level: "beginner" };

async function started() {
  const sock = new FakeSocket();
  const a = fakeAudio();
  const hook = renderHook(() => useRealtimeCall({ openSocket: () => sock, createAudio: () => a.io }));
  await act(async () => { await hook.result.current.start(SETTINGS); });
  act(() => sock.open());
  act(() => sock.json({ type: "ready" }));
  return { sock, a, hook };
}

describe("useRealtimeCall", () => {
  it("opens one socket, says start with the character, and the character speaks first (voice, with captions)", async () => {
    const { sock, a, hook } = await started();
    expect(sock.msgs()[0]).toMatchObject({ type: "start", character: "zed" });
    expect(hook.result.current.phase).toBe("thinking");
    act(() => sock.bin());
    expect(hook.result.current.phase).toBe("speaking");
    expect(a.st.played).toBe(1);
    act(() => sock.json({ type: "transcript", role: "character", text: "Hello, I am Zed." }));
    expect(hook.result.current.last?.say).toBe("Hello, I am Zed.");
  });

  it("the text box works at any time, on the same socket, and typing while it talks interrupts", async () => {
    const { sock, a, hook } = await started();
    act(() => sock.bin());
    act(() => sock.json({ type: "transcript", role: "character", text: "One two three four" }));
    a.st.playedSec = 1; a.st.queuedSec = 2; // half of the audio was heard
    act(() => hook.result.current.type("what is a verb?"));
    expect(a.st.flushes).toBe(1);
    const m = sock.msgs();
    expect(m.map((x) => x.type)).toEqual(["start", "interrupt", "user_text"]);
    expect(m[2]?.text).toBe("what is a verb?");
    expect(hook.result.current.log).toEqual([
      { role: "character", text: "One two …" },
      { role: "student", text: "what is a verb?" },
    ]);
    expect(hook.result.current.phase).toBe("thinking");
    expect(sock.closed).toBe(false);
  });

  it("stale audio of the interrupted answer is not played, but the next answer is", async () => {
    const { sock, a, hook } = await started();
    act(() => sock.bin());
    act(() => hook.result.current.interrupt());
    const before = a.st.played;
    act(() => sock.bin()); // late chunk of the old answer
    expect(a.st.played).toBe(before);
    act(() => sock.json({ type: "turn_complete" }));
    act(() => sock.bin());
    expect(a.st.played).toBe(before + 1);
  });

  it("mute stops microphone audio only: socket, memory and the answer in progress are untouched", async () => {
    const { sock, a, hook } = await started();
    act(() => sock.bin());
    act(() => sock.json({ type: "transcript", role: "character", text: "Still talking" }));
    a.st.frameCb?.(new ArrayBuffer(1280));
    expect(sock.frames()).toBe(1);
    act(() => hook.result.current.toggleMute());
    expect(hook.result.current.muted).toBe(true);
    expect(a.st.micOn).toBe(false);
    a.st.frameCb?.(new ArrayBuffer(1280));
    expect(sock.frames()).toBe(1); // nothing sent while muted
    expect(sock.msgs().some((x) => x.type === "audio_end")).toBe(true);
    expect(sock.msgs().some((x) => x.type === "interrupt" || x.type === "end")).toBe(false);
    expect(sock.closed).toBe(false);
    expect(a.st.flushes).toBe(0);
    expect(hook.result.current.phase).toBe("speaking");
    expect(hook.result.current.last?.say).toBe("Still talking");
    act(() => hook.result.current.toggleMute());
    a.st.frameCb?.(new ArrayBuffer(1280));
    expect(sock.frames()).toBe(2);
  });

  it("returns to listening after the answer finishes playing, and records it", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    try {
      const { sock, a, hook } = await started();
      act(() => sock.bin());
      act(() => sock.json({ type: "transcript", role: "character", text: "Hi there" }));
      act(() => sock.json({ type: "turn_complete" }));
      a.st.playing = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(hook.result.current.phase).toBe("listening");
      expect(hook.result.current.log).toEqual([{ role: "character", text: "Hi there" }]);
    } finally { vi.useRealTimers(); }
  });

  it("server errors show a message and Try again reconnects with the history", async () => {
    const { sock, hook } = await started();
    act(() => sock.bin());
    act(() => sock.json({ type: "transcript", role: "character", text: "Hello" }));
    act(() => sock.json({ type: "turn_complete" }));
    act(() => sock.json({ type: "error", message: "Gemini refused the key (HTTP 403)." }));
    expect(hook.result.current.error).toMatch(/refused the key/);
    act(() => hook.result.current.retry());
    expect(hook.result.current.phase).toBe("connecting");
  });

  it("works without a microphone: it says so and typing still works", async () => {
    const sock = new FakeSocket();
    const a = fakeAudio();
    a.io.startMic = async () => { throw new Error("denied"); };
    const hook = renderHook(() => useRealtimeCall({ openSocket: () => sock, createAudio: () => a.io }));
    await act(async () => { await hook.result.current.start(SETTINGS); });
    act(() => sock.open()); act(() => sock.json({ type: "ready" }));
    expect(hook.result.current.recorderError).toMatch(/microphone is not available/);
    act(() => hook.result.current.type("hello"));
    expect(sock.msgs().at(-1)).toMatchObject({ type: "user_text", text: "hello" });
  });

  it("typing before the connection is open is not lost", async () => {
    const sock = new FakeSocket();
    const a = fakeAudio();
    const hook = renderHook(() => useRealtimeCall({ openSocket: () => sock, createAudio: () => a.io }));
    await act(async () => { await hook.result.current.start(SETTINGS); });
    act(() => hook.result.current.type("hello early"));
    expect(sock.sent.length).toBe(0);
    act(() => sock.open());
    expect(sock.msgs().map((x) => x.type)).toEqual(["start", "user_text"]);
  });

  it("end closes the socket and the audio", async () => {
    const { sock, a, hook } = await started();
    act(() => hook.result.current.end());
    expect(sock.closed).toBe(true);
    expect(a.st.closed).toBe(true);
    expect(hook.result.current.phase).toBe("off");
  });
});

describe("truncateToHeard", () => {
  it("keeps the heard share of the words", () => {
    expect(truncateToHeard("a b c d e f g h", 0.5)).toBe("a b c d …");
    expect(truncateToHeard("a b c", 1)).toBe("a b c");
    expect(truncateToHeard("a b c", 0)).toBe("");
  });
});
