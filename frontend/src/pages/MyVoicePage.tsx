import { Loading } from "../ui/Skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import type { OwnVoicesState } from "../api/types";
import { Icon } from "../ui/Icon";
import { useRecorder, MAX_RECORDING_SECONDS, type RecorderDeps } from "../voice/useRecorder";

type Api = Pick<ApiClient, "getOwnVoices" | "getConsentStatement" | "createOwnVoice" | "deleteOwnVoice" | "ownVoiceSampleUrl">;

const LANGUAGE_NAMES: Record<string, string> = {
  ar: "Arabic", da: "Danish", de: "German", el: "Greek", en: "English", es: "Spanish", fi: "Finnish", fr: "French",
  he: "Hebrew", hi: "Hindi", it: "Italian", ja: "Japanese", ko: "Korean", ms: "Malay", nl: "Dutch", no: "Norwegian",
  pl: "Polish", pt: "Portuguese", ru: "Russian", sv: "Swedish", sw: "Swahili", tr: "Turkish", zh: "Chinese",
};
const SAMPLE_TEXT =
  "The quick brown fox jumps over the lazy dog. Learning is easier when someone explains it clearly, one small step at a time, and then asks you a question to check that it made sense.";

const SAMPLE_BY_LANGUAGE: Record<string, string> = {
  en: SAMPLE_TEXT,
  hi: "सीखना तब आसान होता है जब कोई चीज़ को साफ़ तरीके से, एक-एक कदम करके समझाए, और फिर एक सवाल पूछकर देखे कि बात समझ में आई या नहीं।",
  es: "Aprender es más fácil cuando alguien lo explica con claridad, paso a paso, y luego hace una pregunta para comprobar que se entendió.",
  fr: "Apprendre est plus facile quand quelqu'un explique clairement, pas à pas, puis pose une question pour vérifier que c'est compris.",
  de: "Lernen fällt leichter, wenn jemand es klar erklärt, Schritt für Schritt, und dann eine Frage stellt, um zu prüfen, ob es verstanden wurde.",
};

function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code;
}

function Take({ label, blob, onRedo, onRecord, recording, seconds, disabled }: {
  label: string;
  blob: Blob | null;
  onRecord: () => void;
  onRedo: () => void;
  recording: boolean;
  seconds: number;
  disabled: boolean;
}) {
  const url = useRef<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = blob && typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null;
    setSrc(url.current);
    return () => {
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, [blob]);
  const pct = Math.min(100, (seconds / MAX_RECORDING_SECONDS) * 100);
  return (
    <div className={`take${recording ? " take-rec" : ""}${blob && !recording ? " take-done" : ""}`}>
      <div className="take-main">
        <button type="button" className={`rec-btn${recording ? " on" : ""}`} onClick={onRecord} disabled={disabled && !recording}>
          <span className="rec-dot" aria-hidden="true">{recording ? <Icon name="stop" size={16} /> : <Icon name="record" size={22} />}</span>
          {recording ? `Stop (${seconds.toFixed(0)} s)` : blob ? `Record ${label} again` : `Record ${label}`}
        </button>
        {recording && (
          <div className="rec-live" aria-hidden="true">
            <span className="bars"><i /><i /><i /><i /><i /><i /><i /></span>
            <span className="meter"><i style={{ width: `${pct}%` }} /></span>
          </div>
        )}
      </div>
      {blob && !recording && (
        <div className="take-review">
          {src && <audio controls src={src} aria-label={`Your ${label}`} />}
          <button type="button" onClick={onRedo}>Discard</button>
        </div>
      )}
    </div>
  );
}

/** "My voice": record yourself, say the consent sentence, and PodClass can speak lessons in a synthetic copy of your voice. */
export function MyVoicePage({ api, recorderDeps }: { api: Api; recorderDeps?: RecorderDeps }) {
  const [state, setState] = useState<OwnVoicesState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [statement, setStatement] = useState("");
  const [sample, setSample] = useState<Blob | null>(null);
  const [consent, setConsent] = useState<Blob | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [which, setWhich] = useState<"sample" | "consent" | null>(null);
  const recorder = useRecorder(recorderDeps);
  const recording = recorder.state.status === "recording";
  const seconds = recorder.state.status === "recording" ? recorder.state.seconds : 0;

  const load = useCallback(async () => {
    try {
      setState(await api.getOwnVoices());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your voices.");
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const n = name.trim();
    if (!n) {
      setStatement("");
      return;
    }
    let live = true;
    const t = window.setTimeout(() => {
      api.getConsentStatement(n).then((s) => live && setStatement(s)).catch(() => live && setStatement(""));
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [api, name]);

  // Stop automatically at the recorder's limit.
  useEffect(() => {
    if (recording && seconds >= MAX_RECORDING_SECONDS - 0.5 && which) void toggle(which);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, seconds]);

  async function toggle(target: "sample" | "consent") {
    if (recording) {
      const blob = await recorder.stop();
      if (blob) (which === "consent" ? setConsent : setSample)(blob);
      setWhich(null);
      return;
    }
    setWhich(target);
    setMessage(null);
    await recorder.start();
  }

  async function create() {
    if (!sample || !consent) return;
    setBusy(true);
    setMessage(null);
    try {
      const v = await api.createOwnVoice({ name: name.trim(), language, referenceText: readingText, consentText: statement, sample, consent });
      setMessage(`Saved. "${v.name}" now appears in the voice lists when the voice add-on is running.`);
      setName("");
      setSample(null);
      setConsent(null);
      setAgreed(false);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await api.deleteOwnVoice(id);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!state) return <Loading />;
  const languages = state.addonLanguages.length > 0 ? state.addonLanguages : ["en"];
  const full = state.voices.length >= state.maxPerPerson;
  const readingText = SAMPLE_BY_LANGUAGE[language] ?? "";
  const ready = !!sample && !!consent && agreed && name.trim() !== "" && statement !== "" && !busy;

  return (
    <section className="page voice-page">
      <header className="page-head">
        <h1>My voice</h1>
        <p className="muted">
          Record yourself and PodClass can speak lessons and podcasts in a synthetic copy of <em>your own</em> voice. Only
          record your own voice. You can delete it at any time.
        </p>
      </header>
      {!state.addonReady && (
        <p role="status" className="notice">
          The voice add-on is not running on this server, so a new voice can be saved but not spoken yet. Setup steps are in
          docs/OWN_VOICE.md (start <code>tools/clone_service/server.py</code> and set <code>PODCLASS_CLONE_URL</code>).
        </p>
      )}

      <section className="card" aria-labelledby="my-voices-heading">
        <h2 id="my-voices-heading">Your voices</h2>
        {state.voices.length === 0 ? (
          <div className="empty">
            <Icon name="voice" size={40} />
            <p className="muted">None yet. Add your first voice below.</p>
          </div>
        ) : (
          <ul className="voice-list">
            {state.voices.map((v) => (
              <li key={v.id} className="voice-card">
                <span className="voice-initial" aria-hidden="true">{v.name.slice(0, 1).toUpperCase()}</span>
                <div className="voice-meta">
                  <strong>{v.name}</strong>
                  <span className="muted">{languageName(v.language)} · {(v.sampleMs / 1000).toFixed(0)} s sample</span>
                  <audio controls preload="none" src={api.ownVoiceSampleUrl(v.id)} aria-label={`Sample of ${v.name}`} />
                </div>
                <button type="button" className="icon-btn" onClick={() => void remove(v.id)} disabled={busy} aria-label={`Delete ${v.name}`}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="new-voice-heading">
        <h2 id="new-voice-heading">Add a voice</h2>
        {full ? (
          <p>You have {state.maxPerPerson} voices, the most allowed. Delete one to add another.</p>
        ) : (
          <>
            <label htmlFor="ov-name">Your name</label>
            <input id="ov-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} disabled={busy} />
            <label htmlFor="ov-lang">Language you will record in</label>
            <select id="ov-lang" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
              {languages.map((c) => (
                <option key={c} value={c}>{languageName(c)}</option>
              ))}
            </select>

            <h3 className="step"><span className="step-n" aria-hidden="true">1</span>Read this aloud (10 to 30 seconds)</h3>
            {readingText !== "" ? (
              <blockquote lang={language}>{readingText}</blockquote>
            ) : (
              <p>Read anything you like in {languageName(language)}: a few sentences from a book or a news article, for 10 to 30 seconds.</p>
            )}
            <Take label="sample" blob={sample} recording={recording && which === "sample"} seconds={seconds} disabled={busy || recording}
              onRecord={() => void toggle("sample")} onRedo={() => setSample(null)} />

            <h3 className="step"><span className="step-n" aria-hidden="true">2</span>Say the consent sentence</h3>
            {statement ? <blockquote>{statement}</blockquote> : <p className="muted">Type your name above to see the sentence.</p>}
            <Take label="consent" blob={consent} recording={recording && which === "consent"} seconds={seconds} disabled={busy || recording || statement === ""}
              onRecord={() => void toggle("consent")} onRedo={() => setConsent(null)} />
            {recorder.state.error && <p role="alert" className="notice notice-error">{recorder.state.error}</p>}

            <label className="agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={busy} />
              <span>I am the person speaking, and I agree to the sentence above.</span>
            </label>
            <ul className="checklist" aria-live="polite" aria-label="What is still needed">
              {([
                [name.trim() !== "", "Type your name (above)"],
                [!!sample, "Record the reading sample (step 1)"],
                [!!consent, "Record the consent sentence (step 2)"],
                [agreed, "Tick the box that says it is your voice"],
              ] as Array<[boolean, string]>).map(([done, text]) => (
                <li key={text} className={done ? "done" : "todo"}><span aria-hidden="true">{done ? "✓" : "○"}</span> {text}{done ? " — done" : ""}</li>
              ))}
            </ul>
            <button type="button" className="primary start-call" onClick={() => void create()} disabled={!ready}>{busy ? "Saving…" : "Create my voice"}</button>
          </>
        )}
        {message && <p role="status" className="notice">{message}</p>}
        <p className="muted">
          The server checks that you spoke the consent sentence. It cannot prove the voice belongs to you, so only use your
          own voice.
        </p>
      </section>
    </section>
  );
}
