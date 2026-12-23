import { Loading } from "../ui/Skeleton";
import { useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LiveCharacter, SpeechInput } from "../api/types";
import { CharacterAvatar, type AvatarMood } from "../live/CharacterAvatar";
import { useLiveCall } from "../live/useLiveCall";
import { createBrowserSpeaker, type Speaker } from "../voice/speaker";
import { useLanguages } from "../voice/languages";
import type { RecorderDeps } from "../voice/useRecorder";

type Api = Pick<ApiClient, "getLiveCharacters" | "liveTurn" | "getSpeechInput" | "transcribe" | "getLanguages">;

const PHASE_TEXT = {
  off: "",
  thinking: "Thinking…",
  speaking: "Speaking",
  listening: "Listening… just talk, then pause",
  hearing: "Got it, writing it down…",
  waiting: "Your turn: type below",
} as const;

function moodOf(phase: keyof typeof PHASE_TEXT): AvatarMood {
  if (phase === "speaking") return "speaking";
  if (phase === "thinking" || phase === "hearing") return "thinking";
  if (phase === "listening") return "listening";
  return "idle";
}

/** A live call with an animated character: talk, hear it answer, and in language mode get meanings and corrections. */
export function LivePage({ api, speaker, recorderDeps }: { api: Api; speaker?: Speaker; recorderDeps?: RecorderDeps }) {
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
  const call = useLiveCall(api, own, recorderDeps);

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
      <section>
        <h1>Live call</h1>
        <p className="muted">
          Talk with a character and hear it answer. It takes a few seconds to think each turn, and the face is a cartoon whose mouth follows the
          loudness of the voice.
        </p>
        <h2>Who do you want to talk to?</h2>
        <div className="character-picker">
          {characters.map((c) => (
            <button key={c.id} type="button" aria-pressed={character === c.id} onClick={() => setCharacter(c.id)}>
              <CharacterAvatar characterId={c.id} mood="idle" level={() => 0} />
              <strong>{c.name}</strong>
              <br />
              <span className="muted">{c.tagline}</span>
            </button>
          ))}
        </div>
        <div className="card">
          <div className="row" role="radiogroup" aria-label="What for">
            <label><input type="radio" name="live-mode" checked={mode === "chat"} onChange={() => setMode("chat")} /> Just talk</label>
            <label><input type="radio" name="live-mode" checked={mode === "language"} onChange={() => setMode("language")} /> Practise a language</label>
          </div>
          <label htmlFor="live-lang">{mode === "language" ? "Language to practise" : "Language to talk in"}</label>
          <select id="live-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {speakable.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
          {mode === "language" && (
            <>
              <label htmlFor="live-native">Explain things to me in</label>
              <select id="live-native" value={native} onChange={(e) => setNative(e.target.value)}>
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
              <label htmlFor="live-level">My level</label>
              <select id="live-level" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </>
          )}
          {!hearsLanguage && (
            <p role="status" className="muted">
              This server cannot listen in {speakable.find((l) => l.code === language)?.name ?? language}, so you will type your side and hear the
              character speak.
            </p>
          )}
          <button
            type="button"
            className="primary"
            onClick={() => void call.start({ character, language, nativeLanguage: mode === "language" ? native : language, mode, level, listenLanguage: hearsLanguage ? (language === "hinglish" ? "hi" : language) : null })}
          >
            Start the call with {chosen?.name ?? "the character"}
          </button>
        </div>
      </section>
    );
  }

  const mood = moodOf(call.phase);
  return (
    <section className="live-stage" aria-live="polite">
      <h1>{chosen?.name ?? "Call"}</h1>
      <div className="live-frame">
        <CharacterAvatar characterId={character} mood={mood} level={() => own.level()} />
      </div>
      <p role="status">{PHASE_TEXT[call.phase]}</p>
      {call.error && <p role="alert">{call.error}</p>}
      {call.recorderError && <p role="alert">{call.recorderError}</p>}
      {call.last?.note && <p className="muted">{call.last.note}</p>}

      <div className="row">
        {call.phase === "speaking" && <button type="button" onClick={call.interrupt}>Interrupt</button>}
        {hearsLanguage && <button type="button" onClick={call.toggleMute} aria-pressed={call.muted}>{call.muted ? "Turn the microphone on" : "Mute the microphone"}</button>}
        <button type="button" onClick={call.end}>End call</button>
      </div>

      <label><input type="checkbox" checked={captions} onChange={(e) => setCaptions(e.target.checked)} /> Show captions</label>
      {captions && call.last && (
        <div className="card live-captions">
          <p><strong>{chosen?.name}:</strong> {call.last.say}</p>
          {call.last.explain && <p className="muted">{call.last.explain}</p>}
          {call.last.correction && <p className="live-correction"><strong>Better:</strong> {call.last.correction}</p>}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const t = typed;
          setTyped("");
          void call.type(t);
        }}
      >
        <label htmlFor="live-typed">Type instead</label>
        <input id="live-typed" value={typed} maxLength={600} onChange={(e) => setTyped(e.target.value)} disabled={call.phase === "thinking"} />
        <button type="submit" disabled={typed.trim() === "" || call.phase === "thinking"}>Send</button>
      </form>

      {call.log.length > 0 && (
        <details>
          <summary>Everything said so far</summary>
          <ul>
            {call.log.map((t, i) => (
              <li key={i}><strong>{t.role === "student" ? "You" : chosen?.name}:</strong> {t.text}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
