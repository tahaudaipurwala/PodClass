import { useCallback, useEffect, useRef, useState } from "react";
import type { Podcast } from "../api/types";
import { browserSynth, deviceCanSpeak, speakTurn, type SynthLike } from "./deviceVoice";

export type PlaySource = "server" | "device";

/** The part of an audio element the player uses. */
export interface AudioLike {
  src: string;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

export interface PlaybackDeps {
  createAudio: () => AudioLike;
  synth: () => SynthLike | null;
  /** Pause between two parts, ms. */
  gapMs: number;
}

export const defaultPlaybackDeps: PlaybackDeps = { createAudio: () => new Audio() as unknown as AudioLike, synth: browserSynth, gapMs: 220 };

/**
 * Listen while it is still being made. Server voices: part i plays the moment its audio exists (the server voices the
 * parts in order, faster than they play), and the player waits for the next part if it catches up. Device voice: no
 * server audio at all, so it starts at once and works for every language the device can read.
 */
export function usePodcastPlayback(podcast: Podcast | null, resolve: (url: string) => string | null, deps: PlaybackDeps = defaultPlaybackDeps) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState<PlaySource>("server");
  const [rate, setRateState] = useState(1);
  const [finished, setFinished] = useState(false);
  const audio = useRef<AudioLike | null>(null);
  const cancelDevice = useRef<(() => void) | null>(null);
  const loadedFor = useRef<string | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const rateRef = useRef(1);

  const turns = podcast?.turns ?? [];
  const turn = turns[index];
  const audioUrl = turn?.audio_url ?? null;
  const deviceOk = deviceCanSpeak(deps.synth(), podcast?.language ?? "en");
  const waiting = playing && source === "server" && audioUrl === null && index < turns.length;
  const rendering = podcast?.audio.status === "rendering";
  /** Waiting for a part that will never come (voicing failed or was cancelled). */
  const stalled = waiting && !rendering && podcast?.audio.status !== "done";

  const stopAll = useCallback(() => {
    audio.current?.pause();
    if (audio.current) { audio.current.onended = null; audio.current.onerror = null; }
    cancelDevice.current?.();
    cancelDevice.current = null;
    loadedFor.current = null;
  }, []);

  const advance = useCallback((from: number) => {
    window.setTimeout(() => {
      setIndex((cur) => {
        if (cur !== from) return cur;
        if (from + 1 >= (podcast?.turns.length ?? 0)) { setPlaying(false); setFinished(true); return from; }
        return from + 1;
      });
    }, depsRef.current.gapMs);
  }, [podcast?.turns.length]);

  // server voices: play part `index` as soon as it exists
  useEffect(() => {
    if (!playing || source !== "server" || audioUrl === null) return;
    const url = resolve(audioUrl);
    if (url === null) return;
    const key = `${index}|${url}`;
    if (loadedFor.current === key) return;
    stopAll();
    loadedFor.current = key;
    audio.current ??= depsRef.current.createAudio();
    const a = audio.current;
    a.src = url;
    a.playbackRate = rateRef.current;
    a.onended = () => advance(index);
    a.onerror = () => advance(index); // a part that cannot load is skipped rather than stopping the show
    void a.play().catch(() => { /* blocked until a click: the Play button is a click */ });
  }, [playing, source, audioUrl, index, resolve, stopAll, advance]);

  // device voice: speak part `index` now
  useEffect(() => {
    if (!playing || source !== "device" || turn === undefined) return;
    const synth = depsRef.current.synth();
    if (synth === null) return;
    stopAll();
    const spoken = speakTurn(synth, turn.text, podcast?.language ?? "en", turn.speaker, rateRef.current);
    cancelDevice.current = spoken.cancel;
    void spoken.done.then(() => { if (cancelDevice.current === spoken.cancel) advance(index); });
    return () => spoken.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, source, index, turn?.text]);

  useEffect(() => () => stopAll(), [stopAll]);

  const play = useCallback((from?: PlaySource) => {
    if (from) setSource(from);
    setFinished(false);
    if (finished) setIndex(0);
    setPlaying(true);
    if (audio.current && loadedFor.current !== null) void audio.current.play().catch(() => undefined);
  }, [finished]);
  const pause = useCallback(() => {
    setPlaying(false);
    audio.current?.pause();
    cancelDevice.current?.();
    cancelDevice.current = null;
    loadedFor.current = null; // resuming reloads the current part from its start
  }, []);
  const seek = useCallback((i: number) => {
    stopAll();
    setFinished(false);
    setIndex(Math.max(0, Math.min(i, Math.max(0, turns.length - 1))));
  }, [stopAll, turns.length]);
  const setRate = useCallback((r: number) => {
    rateRef.current = r;
    setRateState(r);
    if (audio.current) audio.current.playbackRate = r;
  }, []);
  const switchSource = useCallback((s: PlaySource) => {
    stopAll();
    setSource(s);
  }, [stopAll]);

  return { index, playing, source, rate, waiting, stalled, finished, deviceOk, play, pause, seek, setRate, switchSource };
}
