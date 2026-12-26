import { features } from "../config/features";
import { Loading } from "../ui/Skeleton";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { ApiClient } from "../api/client";
import type { LiveCharacter, SpeechInput } from "../api/types";
import { CharacterAvatar, lookFor, type AvatarMood } from "../live/CharacterAvatar";
import { AudioOrb, MicBars } from "../live/AudioOrb";
import { useMicMonitor } from "../live/useMicMonitor";
import { Icon } from "../ui/Icon";
import { useLiveCall } from "../live/useLiveCall";
import { defaultRealtimeDeps, realtimeAvailable, useRealtimeCall, type RealtimeDeps } from "../live/useRealtimeCall";
import { createBrowserSpeaker, type Speaker } from "../voice/speaker";
import { useLanguages } from "../voice/languages";
import type { RecorderDeps } from "../voice/useRecorder";

type Api = Pick<ApiClient, "getLiveCharacters" | "liveTurn" | "getSpeechInput" | "transcribe" | "getLanguages"> & Partial<Pick<ApiClient, "liveSpeak" | "getStatus">>;

const PHASE_WORD = { idle: "waiting", listening: "listening", thinking: "thinking", speaking: "speaking" } as const;
type AnyPhase = "off" | "connecting" | "thinking" | "speaking" | "listening" | "hearing" | "waiting";

const PHASE_TEXT = {
  off: "",
  connecting: "Connecting…",
  thinking: "Thinking…",
  speaking: "Speaking",
  listening: "Listening…",
  hearing: "Listening…",
  waiting: "Your turn: type below",
} as const;

function moodOf(phase: AnyPhase, streaming: boolean): AvatarMood {
  if (phase === "speaking") return "speaking";
  if (phase === "hearing") return streaming ? "listening" : "thinking"; // streaming: "hearing" = you are talking
  if (phase === "thinking" || phase === "connecting") return "thinking";
  if (phase === "listening") return "listening";
  return "idle";
}

/** A live call with an animated character: talk, hear it answer, and in language mode get meanings and corrections. */
/** Call length as m:ss; starts when the call screen appears. */
function Clock() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setN((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return <time>{Math.floor(n / 60)}:{String(n % 60).padStart(2, "0")}</time>;
}

/** Short personality tags, taken from each character's own persona text. */
const TRAITS: Record<string, string[]> = {
  mira: ["Warm", "Patient"],
  arjun: ["Cheerful", "Coach"],
  zed: ["Curious", "Robot"],
  "nana-lou": ["Calm", "Storyteller"],
};

export function LivePage({ api, speaker, recorderDeps, realtimeDeps, realtimeProbe }: { api: Api; speaker?: Speaker; recorderDeps?: RecorderDeps; realtimeDeps?: RealtimeDeps; realtimeProbe?: () => Promise<boolean> }) {
  const own = useMemo(() => speaker ?? createBrowserSpeaker(), [speaker]);
  const { languages } = useLanguages(api as ApiClient);
  const [characters, setCharacters] = useState<LiveCharacter[] | null>(null);
  const [speech, setSpeech] = useState<SpeechInput | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [character, setCharacter] = useState("mira");
  const [mode, setMode] = useState<"chat" | "language">("chat");
  const [language, setLanguage] = useState("en");
  const [native, setNative] = useState("en");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">("beginner");
  const [captions, setCaptions] = useState(true);
  const [typed, setTyped] = useState("");
  const classic = useLiveCall(api, own, recorderDeps);
  const stream = useRealtimeCall(realtimeDeps ?? defaultRealtimeDeps);
  // Is the streaming call (one open connection, voice both ways) available? If not, the older turn-by-turn call is used.
  const [streamOk, setStreamOk] = useState<boolean | null>(null);
  const [engine, setEngine] = useState<"stream" | "classic">("classic");
  const streaming = engine === "stream";
  const call = streaming ? stream : classic;
  const [stage, setStage] = useState<"orb" | "character">("orb");
  useEffect(() => {
    let live = true;
    void (features.liveStream ? (realtimeProbe ?? realtimeAvailable)() : Promise.resolve(false)).then((ok) => { if (live) setStreamOk(ok); });
    return () => { live = false; };
  }, [realtimeProbe]);
  // One microphone stream for the call: a real level for the "You" badge, and talking over the character stops it.
  const mic = useMicMonitor({ active: !streaming && classic.phase !== "off", muted: classic.muted, strict: classic.phase === "speaking", onSpeechStart: classic.bargeIn });
  const micLevel = streaming ? stream.micLevel : mic.level;

  useEffect(() => {
    api.getLiveCharacters().then(setCharacters).catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Could not load the characters."));
    api.getSpeechInput().then(setSpeech).catch(() => setSpeech({ available: false, languages: [] }));
  }, [api]);

  const speakable = languages.filter((l) => l.speech);
  const hearsLanguage = speech?.available === true && speech.languages.includes(language === "hinglish" ? "hi" : language);
  const inCall = call.phase !== "off";
  const chosen = characters?.find((c) => c.id === character);

  if (loadError) return <p role="alert">{loadError}</p>;
  if (!characters) return <Loading />;

  if (!inCall) {
    return (
      <section className="live-setup">
        <header className="page-head">
          <h1>Live call</h1>
          <p className="muted">
            {streamOk
              ? "A real-time voice call. The character greets you out loud, you can talk over it, and you can type at any time. Headphones work best: on speakers the microphone can hear the character."
              : "Talk with a character and hear it answer. The face is an illustration whose mouth follows the loudness of the voice."}
          </p>
        </header>
        <h2>Who do you want to talk to?</h2>
        <div className="character-picker">
          {characters.map((c) => (
            <button key={c.id} type="button" className="char-card" aria-pressed={character === c.id} onClick={() => setCharacter(c.id)} style={{ "--char": lookFor(c.id).shirt } as CSSProperties}>
              <span className="char-art"><CharacterAvatar characterId={c.id} mood="idle" level={() => 0} /></span>
              <strong>{c.name}</strong>
              <span className="muted">{c.tagline}</span>
              {TRAITS[c.id] !== undefined && <span className="char-tags">{TRAITS[c.id]!.map((t) => <span key={t} className="char-tag">{t}</span>)}</span>}
              <span className="char-tick" aria-hidden="true"><Icon name="check" size={16} /></span>
            </button>
          ))}
        </div>
        <div className="card live-options">
          <div className="row" role="radiogroup" aria-label="What for">
            <label><input type="radio" name="live-mode" checked={mode === "chat"} onChange={() => setMode("chat")} /> Just talk</label>
            <label><input type="radio" name="live-mode" checked={mode === "language"} onChange={() => setMode("language")} /> Practise a language</label>
          </div>
          <div className="field-grid">
            <div>
              <label htmlFor="live-lang">{mode === "language" ? "Language to practise" : "Language to talk in"}</label>
              <select id="live-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {speakable.map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </div>
            {mode === "language" && (
              <>
                <div>
                  <label htmlFor="live-native">Explain things to me in</label>
                  <select id="live-native" value={native} onChange={(e) => setNative(e.target.value)}>
                    {languages.map((l) => (
                      <option key={l.code} value={l.code}>{l.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="live-level">My level</label>
                  <select id="live-level" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </>
            )}
          </div>
          {streamOk === false && (
            <p role="status" className="notice engine-note">
              Real-time voice is off on this server (the streaming relay is not running or has no Gemini key), so this call works turn by turn and is slower.
              Start everything with <code>.\scripts\run-dev.ps1</code>.
            </p>
          )}
          {!streaming && !hearsLanguage && streamOk !== true && (
            <p role="status" className="notice">
              This server cannot listen in {speakable.find((l) => l.code === language)?.name ?? language}, so you will type your side and hear the
              character speak.
            </p>
          )}
          <button
            type="button"
            className="primary start-call"
            onClick={() => {
              if (streamOk) {
                setEngine("stream");
                void stream.start({ character, language, nativeLanguage: mode === "language" ? native : language, mode, level });
              } else {
                setEngine("classic");
                void classic.start({ character, language, nativeLanguage: mode === "language" ? native : language, mode, level, listenLanguage: hearsLanguage ? (language === "hinglish" ? "hi" : language) : null });
              }
            }}
          >
            <Icon name="live" size={20} /> Start the call with {chosen?.name ?? "the character"}
          </button>
        </div>
      </section>
    );
  }

  const mood = moodOf(call.phase, streaming);
  const outLevel = () => (streaming ? stream.outLevel() : own.level());
  const orbColor = lookFor(character).shirt;
  return (
    <section className="live-stage" aria-live="polite" style={{ "--char": lookFor(character).shirt } as CSSProperties}>
      <div className={`vc mood-${mood}`}>
        <div className="vc-bg" aria-hidden="true"><i /><i /><i /></div>
        <header className="vc-top">
          <h1 className="vc-name">{chosen?.name ?? "Call"}</h1>
          <span className="vc-chip"><span className={`phase-dot phase-${mood}`} aria-hidden="true" /> <Clock /></span>
        </header>
        <div className="vc-avatar">
          <span className="ring ring-1" aria-hidden="true" />
          <span className="ring ring-2" aria-hidden="true" />
          {stage === "orb" ? (
            <AudioOrb mood={mood} color={orbColor} label={`${chosen?.name ?? "The character"} is ${PHASE_WORD[mood]}`} level={() => (mood === "speaking" ? outLevel() : mood === "listening" ? micLevel() : 0)} />
          ) : (
            <CharacterAvatar characterId={character} mood={mood} level={outLevel} />
          )}
        </div>
        {captions && call.last && <p className="vc-caption"><strong>{chosen?.name}</strong> {call.last.say}</p>}
        <div className={`vc-self ${call.phase === "listening" || call.phase === "hearing" ? "live" : ""}`} aria-hidden="true">
          <MicBars level={micLevel} muted={call.muted} />
          <small>{call.muted ? "Muted" : "You"}</small>
        </div>
      </div>
      <p role="status" className="call-status">
        {streaming && call.muted
          ? "Microphone muted"
          : call.muted && call.phase !== "thinking" && call.phase !== "speaking"
          ? "Muted: type below or turn the microphone on"
          : call.phase === "thinking" ? `${chosen?.name ?? "The AI"} is thinking…`
          : call.phase === "speaking" ? `${chosen?.name ?? "The AI"} is speaking: talk to interrupt`
          : PHASE_TEXT[call.phase]}
        {call.phase === "thinking" && call.waited >= 3 ? ` ${call.waited} s` : ""}
      </p>
      {streaming && stream.timing && (
        <p className="muted engine-note" aria-live="off">
          Last reply: voice started {stream.timing.audioMs != null ? `${(stream.timing.audioMs / 1000).toFixed(1)} s` : "…"} after you stopped
          {stream.timing.model ? ` (${stream.timing.model})` : ""}.
        </p>
      )}
      {call.interim && <p className="vc-interim" aria-live="off">You: {call.interim}</p>}
      {call.phase === "thinking" && call.diagnosis && <p className="notice">{call.diagnosis} You can keep typing: a new message replaces this one.</p>}
      {call.error && (
        <p role="alert" className="notice notice-error">
          {call.error} <button type="button" className="link-button" onClick={() => void call.retry()}>Try again</button>
        </p>
      )}
      {call.recorderError && <p role="alert" className="notice notice-error">{call.recorderError}</p>}
      {call.last?.note && <p className="muted">{call.last.note}</p>}

      <div className="call-controls">
        {call.phase === "speaking" && (
          <button type="button" className="round" onClick={call.interrupt}><Icon name="stop" size={22} /><span>Interrupt</span></button>
        )}
        {(streaming || hearsLanguage) && (
          <button type="button" className="round" onClick={call.toggleMute} aria-pressed={call.muted}>
            <Icon name={call.muted ? "micoff" : "mic"} size={22} />
            <span>{call.muted ? "Turn the microphone on" : "Mute the microphone"}</span>
          </button>
        )}
        <button type="button" className="round end" onClick={call.end}><Icon name="endcall" size={22} /><span>End call</span></button>
      </div>

      <label className="switch-row"><input type="checkbox" checked={captions} onChange={(e) => setCaptions(e.target.checked)} /> Show captions</label>
      <label className="switch-row"><input type="checkbox" checked={stage === "character"} onChange={(e) => setStage(e.target.checked ? "character" : "orb")} /> Show the character instead of the orb</label>
      {captions && call.last && (call.last.explain || call.last.correction) && (
        <div className="bubble-thread live-captions">
          {call.last.explain && <p className="bubble bubble-note">{call.last.explain}</p>}
          {call.last.correction && <p className="bubble bubble-fix live-correction"><strong>Better</strong>{call.last.correction}</p>}
        </div>
      )}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          const t = typed;
          setTyped("");
          void call.type(t);
        }}
      >
        <label htmlFor="live-typed" className="visually-hidden">Type instead</label>
        <input id="live-typed" value={typed} placeholder="Type instead…" maxLength={600} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" className="primary send" aria-label="Send" disabled={typed.trim() === ""}><Icon name="send" size={20} /></button>
      </form>

      {call.log.length > 0 && (
        <details className="call-log">
          <summary>Everything said so far</summary>
          <ul className="bubble-thread">
            {call.log.map((t, i) => (
              <li key={i} className={`bubble ${t.role === "student" ? "bubble-me" : "bubble-them"}`}>
                <strong>{t.role === "student" ? "You" : chosen?.name}</strong>
                {t.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
