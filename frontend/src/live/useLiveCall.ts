import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LiveReply, LiveTurnInput, LiveTurnRecord } from "../api/types";
import type { Speaker } from "../voice/speaker";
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

  const listen = useCallback(async () => {
    if (!active.current) return;
    if (mutedRef.current || settings.current?.listenLanguage == null) {
      setPhase("waiting");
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

  const lastText = useRef("");
  const turnId = useRef(0);

  const say = useCallback(async (text: string) => {
    const s = settings.current;
    if (!s || !active.current) return;
    lastText.current = text;
    const myTurn = ++turnId.current;
    abort.current?.abort(); // a newer message replaces one still being thought about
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
      if (url) {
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
  }, [api, speaker, listen]);

  /** Sends the last message again after an error. */
  const retry = useCallback(async () => {
    if (!active.current) return;
    await say(lastText.current);
  }, [say]);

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
    recorderRef.current.cancel();
    setPhase("off");
  }, [speaker]);

  useEffect(() => () => {
    active.current = false;
    abort.current?.abort();
    speaker.stop();
  }, [speaker]);

  /** Stop the character mid-sentence and let the student speak. */
  const interrupt = useCallback(() => {
    speaker.stop(); // play() resolves, then the loop goes on to listen
  }, [speaker]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      recorderRef.current.cancel();
      if (phase === "listening" || phase === "hearing") setPhase("waiting");
    } else if (phase === "waiting") {
      void listen();
    }
  }, [phase, listen]);

  /** Typed words go through the same path as spoken ones. */
  const type = useCallback(async (text: string) => {
    const t = text.trim();
    if (!t || !active.current) return;
    speaker.stop();
    recorderRef.current.cancel();
    await say(t);
  }, [say, speaker]);

  return { phase, last, log, error, muted, start, end, interrupt, toggleMute, type, retry, waited, diagnosis, recorderError: recorder.state.error };
}
