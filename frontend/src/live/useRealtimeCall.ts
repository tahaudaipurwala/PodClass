import { HealthResponse, parseServerMessage } from "../schemas/live";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveReply, LiveTurnRecord } from "../api/types";
import { createBrowserAudio, type AudioIO } from "./realtimeAudio";
import { EnergyVad } from "./vad";

/** CONNECTING -> LISTENING -> THINKING -> SPEAKING; muting is a flag on top of any of them, never a state that ends the call. */
export type RealtimePhase = "off" | "connecting" | "listening" | "hearing" | "thinking" | "speaking";

export interface RealtimeSettings {
  character: string;
  language: string;
  nativeLanguage: string;
  mode: "chat" | "language";
  level: "beginner" | "intermediate" | "advanced";
}

/** The part of WebSocket the hook uses (so tests can supply a fake). */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  send(data: string | ArrayBufferLike | ArrayBufferView): void;
  close(): void;
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: unknown) => void) | null;
  onerror: ((e: unknown) => void) | null;
}

export interface RealtimeDeps {
  openSocket: () => SocketLike;
  createAudio: () => AudioIO;
}

export const defaultRealtimeDeps: RealtimeDeps = {
  openSocket: () => {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(`${proto}//${window.location.host}/api/live-call`) as unknown as SocketLike;
  },
  createAudio: createBrowserAudio,
};

/** Is the streaming call available on this server? (The relay is running and has a Gemini key.) */
export async function realtimeAvailable(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await fetcher("/api/live-call/health", { cache: "no-store" });
    if (!r.ok) return false;
    const j = HealthResponse.safeParse(await r.json());
    return j.success && j.data.available === true;
  } catch {
    return false;
  }
}

const OPEN = 1;
const MAX_RECONNECTS = 2;

/** Keep the words that were actually heard: `heard` is the share (0..1) of the answer's audio that played before it was cut. */
export function truncateToHeard(text: string, heard: number): string {
  if (heard >= 0.999) return text;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const keep = Math.floor(words.length * Math.max(0, heard));
  if (keep === 0) return "";
  return words.slice(0, keep).join(" ") + " …";
}

/**
 * The streaming call. One WebSocket stays open for the whole call and carries microphone audio up and the
 * character's voice down, as it is produced. The character speaks first. Typing, muting and interrupting never
 * close the socket or clear the conversation.
 */
export function useRealtimeCall(deps: RealtimeDeps = defaultRealtimeDeps) {
  const [phase, setPhase] = useState<RealtimePhase>("off");
  const [log, setLog] = useState<LiveTurnRecord[]>([]);
  const [last, setLast] = useState<LiveReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [interim, setInterim] = useState("");
  const [waited, setWaited] = useState(0);
  const [timing, setTiming] = useState<{ captionMs: number | null; audioMs: number | null; model: string } | null>(null);
  const modelRef = useRef("");

  const phaseRef = useRef<RealtimePhase>("off");
  const setPh = useCallback((p: RealtimePhase) => { phaseRef.current = p; setPhase(p); }, []);
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const audio = useRef<AudioIO | null>(null);
  const socket = useRef<SocketLike | null>(null);
  const settings = useRef<RealtimeSettings | null>(null);
  const history = useRef<LiveTurnRecord[]>([]);
  const mutedRef = useRef(false);
  const vad = useRef(new EnergyVad({ startMs: 120, endMs: 600 }));
  const strictVad = useRef(new EnergyVad({ startMs: 260, endMs: 600, minLevel: 0.07 }));
  const reconnects = useRef(0);
  const ending = useRef(false);
  // the answer being spoken right now
  const turn = useRef<{ text: string; done: boolean; ignore: boolean; voiced?: boolean } | null>(null);
  const said = useRef(""); // what the student has said so far this turn (from the server's transcription)
  const frame = useRef(0);
  const outbox = useRef<string[]>([]); // typed before the socket was open: sent as soon as it is

  const commitStudent = useCallback(() => {
    const t = said.current.trim();
    said.current = "";
    setInterim("");
    if (t) {
      history.current = [...history.current, { role: "student", text: t }];
      setLog(history.current);
    }
  }, []);

  const showAnswer = useCallback(() => {
    const t = turn.current;
    if (!t) return;
    const text = t.text.trim();
    setLast({ say: text, explain: "", correction: "", audioUrl: null, durationMs: 0, note: "", llmMs: 0, ttsMs: 0 });
  }, []);

  const finishAnswer = useCallback((heardShare: number) => {
    const t = turn.current;
    if (!t) return;
    const text = truncateToHeard(t.text.trim(), heardShare);
    if (text) history.current = [...history.current, { role: "character", text }];
    setLog(history.current);
    if (text) setLast({ say: text, explain: "", correction: "", audioUrl: null, durationMs: 0, note: "", llmMs: 0, ttsMs: 0 });
    turn.current = null;
  }, []);

  /** Stop the character right now (<50 ms: queued audio is cut, not faded) and keep only the words that were heard. */
  const cut = useCallback((tellServer: boolean) => {
    const a = audio.current;
    const t = turn.current;
    if (!a || !t) return;
    const { playedSec, queuedSec } = a.flush();
    const share = queuedSec > 0 ? Math.min(1, playedSec / queuedSec) : 0;
    if (tellServer && !t.done && socket.current?.readyState === OPEN) socket.current.send(JSON.stringify({ type: "interrupt" }));
    t.ignore = !t.done; // the rest of this answer may still arrive: do not play or show it
    // `share` is of the audio queued so far: exact once the whole answer has arrived, a close approximation before that
    finishAnswer(share);
    if (!t.done) turn.current = { text: "", done: false, ignore: true };
  }, [finishAnswer]);

  const handleJson = useCallback((m: { type?: string | undefined; role?: string | undefined; text?: string | undefined; message?: string | undefined; model?: string | undefined; captionMs?: number | null | undefined; audioMs?: number | null | undefined }) => {
    switch (m.type) {
      case "timing":
        setTiming({ captionMs: m.captionMs ?? null, audioMs: m.audioMs ?? null, model: modelRef.current });
        break;
      case "ready":
        modelRef.current = m.model ?? "";
        reconnects.current = 0;
        setPh("thinking"); // the character is about to greet
        break;
      case "transcript": {
        if (m.role === "student" && m.text) {
          said.current += m.text;
          setInterim(said.current.trim());
        } else if (m.role === "character" && m.text) {
          if (!turn.current) {
            // a caption that arrives just after its answer finished (the server does not order them): add it to that answer
            const lastEntry = history.current[history.current.length - 1];
            if (lastEntry?.role === "character" && phaseRef.current !== "thinking" && phaseRef.current !== "connecting") {
              history.current = [...history.current.slice(0, -1), { role: "character", text: `${lastEntry.text} ${m.text}`.trim() }];
              setLog(history.current);
              break;
            }
            turn.current = { text: "", done: false, ignore: false };
          }
          if (turn.current.ignore) break;
          commitStudent();
          turn.current.text += m.text;
          if (turn.current.voiced) showAnswer(); // captions follow the voice: they appear when it starts, not before
        }
        break;
      }
      case "interrupted": {
        // the server heard the student talk over the character
        if (turn.current && audio.current) {
          const { playedSec, queuedSec } = audio.current.flush();
          finishAnswer(queuedSec > 0 ? Math.min(1, playedSec / queuedSec) : 0);
        } else audio.current?.flush();
        turn.current = null;
        if (phaseRef.current !== "off") setPh("hearing");
        break;
      }
      case "turn_complete":
        if (turn.current) turn.current.done = true;
        if (turn.current?.ignore) turn.current = null;
        break;
      case "go_away":
        break; // the server will close soon; onclose reconnects with the history
      case "error":
        ending.current = true;
        setError(m.message ?? "The voice service stopped.");
        break;
    }
  }, [commitStudent, finishAnswer, setPh, showAnswer]);

  const onAudioChunk = useCallback((buf: ArrayBuffer) => {
    if (!turn.current) turn.current = { text: "", done: false, ignore: false };
    if (turn.current.ignore) return;
    commitStudent();
    if (phaseRef.current !== "speaking") setPh("speaking");
    if (!turn.current.voiced) { turn.current.voiced = true; showAnswer(); }
    audio.current?.play(buf);
  }, [commitStudent, setPh]);

  const connect = useCallback(() => {
    const s = settings.current;
    if (!s) return;
    const ws = depsRef.current.openSocket();
    ws.binaryType = "arraybuffer";
    socket.current = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start", ...s, history: history.current.slice(-12) }));
      for (const t of outbox.current.splice(0)) ws.send(JSON.stringify({ type: "user_text", text: t }));
    };
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        try { const m = parseServerMessage(JSON.parse(e.data)); if (m) handleJson(m); } catch { /* ignore a malformed message */ }
      } else if (e.data instanceof ArrayBuffer) onAudioChunk(e.data);
    };
    ws.onerror = () => { /* onclose follows */ };
    ws.onclose = () => {
      if (socket.current !== ws || ending.current || phaseRef.current === "off") return;
      if (reconnects.current < MAX_RECONNECTS) {
        reconnects.current++;
        setPh("connecting");
        window.setTimeout(() => { if (!ending.current && phaseRef.current !== "off") connect(); }, 400 * reconnects.current);
      } else {
        ending.current = true;
        setError((prev) => prev ?? "The connection dropped and could not be restored.");
      }
    };
  }, [handleJson, onAudioChunk, setPh]);

  const teardown = useCallback(() => {
    ending.current = true;
    window.cancelAnimationFrame(frame.current);
    try { socket.current?.send(JSON.stringify({ type: "end" })); } catch { /* closed */ }
    try { socket.current?.close(); } catch { /* closed */ }
    socket.current = null;
    audio.current?.flush();
    audio.current?.close();
    audio.current = null;
    turn.current = null;
  }, []);

  const start = useCallback(async (s: RealtimeSettings) => {
    teardown();
    ending.current = false;
    settings.current = s;
    history.current = [];
    reconnects.current = 0;
    said.current = "";
    outbox.current = [];
    turn.current = null;
    mutedRef.current = false;
    vad.current.reset();
    strictVad.current.reset();
    setLog([]); setLast(null); setError(null); setMicError(null); setMuted(false); setInterim("");
    setPh("connecting");
    let a: AudioIO;
    try {
      a = depsRef.current.createAudio();
    } catch (e) {
      setError(e instanceof Error ? e.message : "This browser cannot play live audio.");
      return;
    }
    audio.current = a;
    void a.resume(); // we are inside the click that started the call
    connect(); // do not wait for the microphone: the greeting should already be on its way
    try {
      await a.startMic((pcm) => {
        if (!mutedRef.current && socket.current?.readyState === OPEN && phaseRef.current !== "connecting") socket.current.send(pcm);
      });
    } catch {
      setMicError("The microphone is not available (blocked or missing), so you can type your side and still hear the character.");
      return;
    }
    // 60 fps loop: local voice detection. It makes the "you are talking" state and the character's stop instant.
    let lastT = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - lastT);
      lastT = now;
      const au = audio.current;
      if (au && !mutedRef.current) {
        const lv = au.micLevel();
        const speaking = phaseRef.current === "speaking";
        const ev = (speaking ? strictVad.current : vad.current).feed(lv, dt);
        if (ev === "start") {
          if (speaking) cut(true);
          else if (phaseRef.current === "listening") setPh("hearing");
        } else if (ev === "end" && phaseRef.current === "hearing") setPh("thinking");
      }
      // an answer is over when the server says so AND the queued audio has finished playing
      if (phaseRef.current === "speaking" && au && !au.isPlaying() && turn.current?.done) {
        finishAnswer(1);
        setPh("listening");
      }
      frame.current = window.requestAnimationFrame(tick);
    };
    frame.current = window.requestAnimationFrame(tick);
  }, [connect, cut, finishAnswer, setPh, teardown]);

  const end = useCallback(() => {
    if (turn.current) finishAnswer(1);
    teardown();
    setPh("off");
  }, [finishAnswer, setPh, teardown]);

  const type = useCallback((text: string) => {
    const t = text.trim();
    const ws = socket.current;
    if (!t || !ws || phaseRef.current === "off") return;
    if (phaseRef.current === "speaking") cut(true); // typing while it talks interrupts, like speaking does
    commitStudent();
    history.current = [...history.current, { role: "student", text: t }];
    setLog(history.current);
    if (ws.readyState === OPEN) ws.send(JSON.stringify({ type: "user_text", text: t }));
    else outbox.current.push(t); // still connecting: it goes out the moment the connection opens
    setPh("thinking");
  }, [commitStudent, cut, setPh]);

  const interrupt = useCallback(() => {
    if (phaseRef.current === "speaking") { cut(true); setPh("listening"); }
  }, [cut, setPh]);

  /** Mute: nothing leaves the microphone. The socket, the conversation and any answer in progress are untouched. */
  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    audio.current?.setMicEnabled(!next);
    if (next) {
      vad.current.reset(); strictVad.current.reset();
      if (socket.current?.readyState === OPEN) socket.current.send(JSON.stringify({ type: "audio_end" }));
      if (phaseRef.current === "hearing") setPh("listening");
    }
  }, [setPh]);

  const retry = useCallback(() => {
    if (!settings.current) return;
    setError(null);
    ending.current = false;
    reconnects.current = 0;
    try { socket.current?.close(); } catch { /* closed */ }
    setPh("connecting");
    connect();
  }, [connect, setPh]);

  useEffect(() => {
    if (phase !== "thinking" && phase !== "connecting") { setWaited(0); return; }
    const t = window.setInterval(() => setWaited((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  useEffect(() => () => teardown(), [teardown]);

  const diagnosis = waited >= 8 ? `The voice service is slow to answer${modelRef.current ? ` (model ${modelRef.current})` : ""}. It may be busy or on a slow model; you can keep talking or typing.` : null;

  return {
    phase, log, last, error, recorderError: micError, muted, interim, waited, diagnosis, timing,
    start, end, type, interrupt, bargeIn: interrupt, toggleMute, retry,
    micLevel: () => audio.current?.micLevel() ?? 0,
    outLevel: () => audio.current?.outLevel() ?? 0,
  };
}
