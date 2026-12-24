import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LiveReply, LiveTurnInput, LiveTurnRecord } from "../api/types";
import type { Speaker } from "../voice/speaker";
import { browserRecognitionSupported, listenOnce, type BrowserListening } from "./browserListen";
import { MAX_RECORDING_SECONDS, useRecorder, type RecorderDeps } from "../voice/useRecorder";

export type CallPhase = "off" | "thinking" | "speaking" | "listening" | "hearing" | "waiting";

export type CallSettings = Omit<LiveTurnInput, "history" | "text"> & {
  /** Language to listen in (a language the server can transcribe), or null to type only. */
  listenLanguage: string | null;
};

type Api = Pick<ApiClient, "liveTurn" | "transcribe"> & Partial<Pick<ApiClient, "liveSpeak" | "getStatus">>;

const TURN_TIMEOUT_MS = 35_000; // a person will not wait longer than this for words
const VOICE_TIMEOUT_MS = 18_000; // after that the device's own voice reads the words

const MAX_HISTORY = 12; // the server refuses more

function message(e: unknown): string {
  return e instanceof Error ? e.message : "That did not work.";
}

/**
 * The call loop: greet -> speak -> listen (stops by itself after a pause) -> transcribe -> think -> speak ...
 * The microphone is off while the character speaks, so it never hears itself. Everything is turn by turn.
 */
export function useLiveCall(api: Api, speaker: Speaker, recorderDeps?: RecorderDeps) {
  const [phase, setPhase] = useState<CallPhase>("off");
  const [last, setLast] = useState<LiveReply | null>(null);
  const [log, setLog] = useState<LiveTurnRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [interim, setInterim] = useState("");
  const [waited, setWaited] = useState(0);
  const [diagnosis, setDiagnosis] = useState<string | null>(null);

  // While the AI is thinking: count seconds, and after 10 s ask the server why (which provider is resting, and the last error).
  useEffect(() => {
    if (phase !== "thinking") {
      setWaited(0);
      setDiagnosis(null);
      return;
    }
    const t = window.setInterval(() => setWaited((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [phase]);
  useEffect(() => {
    if (waited !== 10 || !api.getStatus) return;
    void api.getStatus().then((st) => {
      const resting = (st.llm.health ?? []).filter((h) => !h.ready);
      if (st.llm.providers.length === 0) setDiagnosis("The server has no AI key set, so nobody can answer. Add one (Settings shows how).");
      else if (resting.length > 0) setDiagnosis(resting.map((h) => `${h.name} is resting${h.lastError ? ` (${h.lastError})` : ""}`).join("; ") + ". Another provider will answer if you added one.");
      else setDiagnosis(`The AI (${st.llm.providers.join(", ")}) has not answered yet. It may be busy or unreachable from this computer: open Settings and press "Check everything".`);
    }).catch(() => setDiagnosis("The PodClass server is not answering. Is it still running?"));
  }, [waited, api]);

  const phaseRef = useRef<CallPhase>("off");
  phaseRef.current = phase;
  const listening = useRef<BrowserListening | null>(null);
  const listenId = useRef(0);
  const skipVoice = useRef(false);
  const voiceAbort = useRef<AbortController | null>(null);
  // The browser's own recogniser is quicker (words appear while talking) and needs no upload to our server first.
  const browserStt = useRef(!recorderDeps && browserRecognitionSupported());
  const settings = useRef<CallSettings | null>(null);
  const history = useRef<LiveTurnRecord[]>([]);
  const active = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const mutedRef = useRef(false);
  const heardRef = useRef<() => void>(() => undefined);

  const recorder = useRecorder(recorderDeps, {
    silenceMs: 1400,
    threshold: 0.015,
    onSilence: () => heardRef.current(),
  });
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const stopListening = useCallback(() => {
    listenId.current++; // anything still waiting on the old listening is ignored
    listening.current?.cancel();
    listening.current = null;
    recorderRef.current.cancel();
    setInterim("");
  }, []);

  const listen = useCallback(async (): Promise<void> => {
    if (!active.current) return;
    if (mutedRef.current || settings.current?.listenLanguage == null) {
      setPhase("waiting");
      return;
    }
    if (browserStt.current) {
      const id = ++listenId.current;
      setPhase("listening");
      setInterim("");
      const l = listenOnce(settings.current.listenLanguage, setInterim);
      listening.current = l;
      const r = await l.result;
      if (listenId.current !== id || !active.current) return; // muted, typed over, or the call ended meanwhile
      listening.current = null;
      setInterim("");
      if (r.kind === "text") {
        await heardTextRef.current(r.text);
      } else if (r.kind === "silence") {
        await listen(); // nothing said: keep listening
      } else if (r.reason === "not-allowed" || r.reason === "service-not-allowed") {
        mutedRef.current = true;
        setMuted(true);
        setPhase("waiting");
        setError("The microphone is blocked. Allow it in the browser's address bar, or type below.");
      } else {
        browserStt.current = false; // e.g. no network to the browser's speech service: use our own recording + server instead
        await listen();
      }
      return;
    }
    setPhase("listening");
    await recorderRef.current.start();
    if (active.current && recorderRef.current.state.error) {
      // microphone refused: carry on by typing
      mutedRef.current = true;
      setMuted(true);
      setPhase("waiting");
    }
  }, []);

  const heardTextRef = useRef<(text: string) => Promise<void>>(async () => undefined);

  const lastText = useRef("");
  const turnId = useRef(0);

  const say = useCallback(async (text: string) => {
    const s = settings.current;
    if (!s || !active.current) return;
    lastText.current = text;
    const myTurn = ++turnId.current;
    skipVoice.current = false;
    abort.current?.abort(); // a newer message replaces one still being thought about
    stopListening();
    setPhase("thinking");
    setError(null);
    const controller = new AbortController();
    abort.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TURN_TIMEOUT_MS);
    const split = typeof api.liveSpeak === "function"; // words first, voice after
    try {
      const { listenLanguage: _listen, ...rest } = s;
      void _listen;
      const reply = await api.liveTurn({ ...rest, history: history.current.slice(-MAX_HISTORY), text, ...(split ? { speak: false } : {}) }, controller.signal);
      clearTimeout(timer);
      if (!active.current || abort.current !== controller) return;
      const added: LiveTurnRecord[] = [];
      if (text !== "") added.push({ role: "student", text });
      added.push({ role: "character", text: reply.say });
      history.current = [...history.current, ...added].slice(-MAX_HISTORY);
      setLog((l) => [...l, ...added]);
      setLast(reply);
      let url = reply.audioUrl;
      let voiceNote = "";
      setPhase("speaking");
      if (split && api.liveSpeak) {
        const voiceController = new AbortController();
        abort.current = voiceController;
        voiceAbort.current = voiceController;
        const voiceTimer = setTimeout(() => voiceController.abort(), VOICE_TIMEOUT_MS);
        try {
          const v = await api.liveSpeak({ character: rest.character, language: rest.language, ...(rest.voice ? { voice: rest.voice } : {}) }, reply.say, voiceController.signal);
          url = v.audioUrl;
          voiceNote = v.note;
        } catch {
          url = null;
          voiceNote = "The server voice was slow, so your device read it aloud.";
        } finally {
          clearTimeout(voiceTimer);
        }
        if (!active.current || abort.current !== voiceController) return;
        if (voiceNote) setLast({ ...reply, note: voiceNote });
      }
      if (skipVoice.current) {
        // the student talked over the character before the voice was ready: no voice, straight to listening
      } else if (url) {
        await speaker.play(url);
      } else if (speaker.speakText && split) {
        await speaker.speakText(reply.say, rest.language);
      }
    } catch (e) {
      clearTimeout(timer);
      if (!active.current) return;
      if (e instanceof DOMException && e.name === "AbortError") {
        if (!timedOut) return; // replaced by a newer message, or the call ended
        setError("The AI is taking too long (over 35 seconds). It may be busy: press Try again, or type your message.");
      } else {
        setError(message(e));
      }
      // The student's words were not answered: keep them out of the history so a retry does not double them.
    }
    if (active.current && turnId.current === myTurn) await listen(); // a newer message is already being handled otherwise
  }, [api, speaker, listen, stopListening]);

  /** Sends the last message again after an error. */
  const retry = useCallback(async () => {
    if (!active.current) return;
    await say(lastText.current);
  }, [say]);

  heardTextRef.current = async (text: string) => {
    const t = text.trim();
    if (!active.current) return;
    if (t === "") await listen();
    else await say(t);
  };

  heardRef.current = async () => {
    if (!active.current) return;
    setPhase("hearing");
    const blob = await recorderRef.current.stop();
    if (!active.current) return;
    if (!blob) {
      await listen();
      return;
    }
    try {
      const t = await api.transcribe(blob, settings.current?.listenLanguage ?? undefined);
      const text = t.text.trim();
      if (!active.current) return;
      if (text === "") {
        await listen();
        return;
      }
      await say(text);
    } catch (e) {
      if (!active.current) return;
      setError(message(e));
      await listen();
    }
  };

  // Never record for ever if the person stays silent or the room is noisy.
  const seconds = recorder.state.status === "recording" ? recorder.state.seconds : 0;
  useEffect(() => {
    if (phase === "listening" && seconds >= MAX_RECORDING_SECONDS) void heardRef.current();
  }, [phase, seconds]);

  const start = useCallback(async (s: CallSettings) => {
    settings.current = s;
    history.current = [];
    active.current = true;
    mutedRef.current = false;
    setMuted(false);
    setLog([]);
    setLast(null);
    setError(null);
    await say("");
  }, [say]);

  const end = useCallback(() => {
    active.current = false;
    abort.current?.abort();
    speaker.stop();
    stopListening();
    setPhase("off");
    setInterim("");
  }, [speaker, stopListening]);

  useEffect(() => () => {
    active.current = false;
    abort.current?.abort();
    speaker.stop();
  }, [speaker]);

  /** Stop the character mid-sentence and let the student speak. Keeps the memory honest: only what was heard stays. */
  const interrupt = useCallback(() => {
    if (!active.current) return;
    const heard = speaker.progress?.() ?? 0;
    skipVoice.current = true;
    voiceAbort.current?.abort();
    if (phaseRef.current === "speaking" && heard > 0 && heard < 0.98) {
      const cut = (text: string) => {
        const end = Math.max(1, Math.floor(text.length * heard));
        const space = text.lastIndexOf(" ", end);
        return `${text.slice(0, space > 10 ? space : end).trim()} …`;
      };
      const lastIndex = history.current.map((h) => h.role).lastIndexOf("character");
      const lastItem = lastIndex >= 0 ? history.current[lastIndex] : undefined;
      if (lastItem) {
        const shortened = cut(lastItem.text);
        history.current = history.current.map((h, i) => (i === lastIndex ? { ...h, text: shortened } : h));
        setLog((l) => {
          const li = l.map((h) => h.role).lastIndexOf("character");
          return l.map((h, i) => (i === li ? { ...h, text: shortened } : h));
        });
      }
    }
    speaker.stop(); // play() resolves, then the loop goes on to listen
  }, [speaker]);

  /** The student began talking over the character (the microphone noticed). */
  const bargeIn = useCallback(() => {
    if (phaseRef.current === "speaking" && !mutedRef.current) interrupt();
  }, [interrupt]);

  /**
   * Mute only switches the microphone off. The call, the thinking in progress and the whole conversation memory
   * are untouched: an answer already being written still arrives and is spoken.
   */
  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      stopListening();
      if (phaseRef.current === "listening" || phaseRef.current === "hearing") setPhase("waiting");
    } else if (phaseRef.current === "waiting") {
      void listen();
    }
  }, [listen, stopListening]);

  /** Typed words go through the same path as spoken ones. */
  const type = useCallback(async (text: string) => {
    const t = text.trim();
    if (!t || !active.current) return;
    speaker.stop();
    stopListening();
    await say(t);
  }, [say, speaker, stopListening]);

  return { phase, last, log, error, muted, start, end, interrupt, bargeIn, toggleMute, type, retry, interim, waited, diagnosis, recorderError: recorder.state.error };
}
