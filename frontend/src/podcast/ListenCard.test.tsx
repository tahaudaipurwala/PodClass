import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Podcast } from "../api/types";
import { ListenCard, formatEta } from "./ListenCard";
import type { AudioLike, PlaybackDeps } from "./usePodcastPlayback";
import type { SynthLike } from "./deviceVoice";

const turn = (i: number, url: string | null) => ({ index: i, speaker: (["presenter", "expert", "student"] as const)[i % 3]!, text: `Part number ${i + 1}.`, audio_url: url, duration_ms: url ? 1000 : null });
function podcast(urls: Array<string | null>, audio: Podcast["audio"]["status"] = "rendering", language = "en"): Podcast {
  return {
    id: "pod_1", status: "ready", title: "T", language, hosts: 3, minutes: 1, word_count: 10, voices: {},
    turns: urls.map((u, i) => turn(i, u)),
    audio: { status: audio, url: null, duration_ms: null, error: null },
  } as unknown as Podcast;
}

function fakeDeps() {
  const el: AudioLike & { played: string[] } = {
    src: "", playbackRate: 1, played: [], onended: null, onerror: null,
    play() { this.played.push(this.src); return Promise.resolve(); },
    pause() { /* nothing */ },
  };
  const spoken: Array<{ text: string; lang: string; pitch: number }> = [];
  let pending: SpeechSynthesisUtterance | null = null;
  const synth: SynthLike = {
    speak(u) { spoken.push({ text: u.text, lang: u.lang, pitch: u.pitch }); pending = u; },
    cancel() { pending = null; },
    getVoices: () => [{ lang: "en-GB", localService: true, name: "A" } as SpeechSynthesisVoice, { lang: "de-DE", localService: true, name: "B" } as SpeechSynthesisVoice],
  };
  (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class { text: string; lang = ""; pitch = 1; rate = 1; voice: unknown = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } };
  const deps: PlaybackDeps = { createAudio: () => el, synth: () => synth, gapMs: 0 };
  return { el, spoken, deps, endSpeech: () => pending?.onend?.(new Event("end") as never) };
}

describe("ListenCard", () => {
  it("plays part 1 as soon as it is voiced, waits for part 2, then continues when it arrives", async () => {
    const f = fakeDeps();
    const resolve = (u: string) => `http://x/${u}`;
    const { rerender } = render(<ListenCard podcast={podcast(["a.wav", null, null])} resolve={resolve} serverVoiceMissing={false} deps={f.deps} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(f.el.played).toEqual(["http://x/a.wav"]);
    expect(screen.getByText(/Voicing 1 \/ 3/)).toBeInTheDocument();
    await act(async () => { f.el.onended?.(); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByText(/Getting part 2 ready/)).toBeInTheDocument();
    rerender(<ListenCard podcast={podcast(["a.wav", "b.wav", null])} resolve={resolve} serverVoiceMissing={false} deps={f.deps} />);
    expect(f.el.played).toEqual(["http://x/a.wav", "http://x/b.wav"]);
  });

  it("with no server voice for the language it offers the device voice and reads every part with a different pitch per host", async () => {
    const f = fakeDeps();
    render(<ListenCard podcast={podcast([null, null, null], "none", "de")} resolve={() => null} serverVoiceMissing={true} deps={f.deps} />);
    expect(screen.getByText(/no de voice installed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Server voices" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(f.spoken[0]).toMatchObject({ text: "Part number 1.", lang: "de" });
    await act(async () => { f.endSpeech(); await new Promise((r) => setTimeout(r, 10)); });
    expect(f.spoken[1]?.text).toBe("Part number 2.");
    expect(f.spoken[1]?.pitch).not.toBe(f.spoken[0]?.pitch);
  });

  it("speed buttons change the playback rate", () => {
    const f = fakeDeps();
    render(<ListenCard podcast={podcast(["a.wav", "b.wav"], "done")} resolve={(u) => u} serverVoiceMissing={false} deps={f.deps} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(f.el.playbackRate).toBe(1.5);
  });

  it("clicking a part jumps to it", () => {
    const f = fakeDeps();
    render(<ListenCard podcast={podcast(["a.wav", "b.wav", "c.wav"], "done")} resolve={(u) => u} serverVoiceMissing={false} deps={f.deps} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: /Part 3,/ }));
    expect(f.el.played.at(-1)).toBe("c.wav");
    expect(screen.getByText(/part 3 of 3/)).toBeInTheDocument();
  });

  it("formats the remaining time", () => {
    expect(formatEta(40)).toBe("about 40 s left");
    expect(formatEta(125)).toBe("about 2 min 5 s left");
    vi.useRealTimers();
  });
});
