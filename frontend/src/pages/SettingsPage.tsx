import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LlmTestResult, ServerStatus } from "../api/types";

function Row({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <li className="status-row">
      <strong>{label}</strong>: <span className={ok ? "ok" : "bad"}>{ok ? "On" : "Off"}</span> <span className="muted">{detail}</span>
    </li>
  );
}

/** What this server can do right now, and a button that proves the language model answers. Keys are never shown. */
function keyWarning(kind: string, length: number): string {
  if (kind === "AQ" && length !== 53) return ". Warning: a new AQ. key is 53 characters. Open the key in AI Studio and use Copy key (the list shows a shortened value)";
  if (kind === "AIza" && length !== 39) return ". Warning: an AIza key is 39 characters; check it was copied completely";
  if (kind === "other") return ". Warning: Gemini keys start with AQ. or AIza";
  return "";
}

function languageDetail(codes: string[], hindi: boolean): string {
  if (codes.length > 0) {
    const names = new Intl.DisplayNames(["en"], { type: "language" });
    const shown = codes.slice(0, 12).map((c) => { try { return names.of(c) ?? c; } catch { return c; } });
    return `${codes.length} languages: ${shown.join(", ")}${codes.length > 12 ? ", …" : ""}`;
  }
  return hindi ? "English and Hindi" : "English only";
}

export function SettingsPage({ api }: { api: Pick<ApiClient, "getStatus" | "testLlm"> }) {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<LlmTestResult | "running" | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await api.getStatus());
    } catch (e) {
      setStatus(null);
      setError(e instanceof Error ? e.message : "Could not read the server status.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runTest() {
    setTest("running");
    try {
      setTest(await api.testLlm());
    } catch (e) {
      setTest({ ok: false, ms: 0, model: null, error: e instanceof Error ? e.message : "The test failed." });
    }
  }

  const ready = status === null ? null : {
    lessons: status.llm.geminiKeySet || status.llm.groqKeySet,
    voices: status.speech.on,
    listening: status.listening.on,
    photos: status.photoReading,
  };
  const flag = (ok: boolean) => <span className={ok ? "ok" : "bad"}>{ok ? "ready" : "not ready"}</span>;

  return (
    <section className="card">
      <h1>Settings and status</h1>
      <p className="muted">
        This page shows what your PodClass server can do right now and how to fix anything that is off. Settings are changed in the server's{" "}
        <code>backend/.env</code> file (then restart the server). API keys live only there and are never shown or sent to this page.
      </p>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {ready !== null && status !== null && (
        <>
          <h2>At a glance</h2>
          <ul className="status-list" aria-label="Summary">
            <li>Write lessons, podcasts and answer questions: {flag(ready.lessons)}</li>
            <li>Speak them aloud (voices): {flag(ready.voices)}</li>
            <li>Understand your voice (speech to text): {flag(ready.listening)}</li>
            <li>Read photos of notes: {flag(ready.photos)}</li>
          </ul>
          <h2>Language model (the brain)</h2>
          <p className="muted">
            Writes every lesson, podcast script and agent answer. PodClass uses Google Gemini; if one model is busy it waits and retries, then tries a
            backup model automatically. A key in <code>.env</code> as <code>GEMINI_API_KEY=...</code> is all that is needed.
          </p>
          <ul className="status-list">
            <Row label="Gemini" ok={status.llm.geminiKeySet} detail={status.llm.geminiKeySet ? `key set (${status.llm.geminiKeyKind === "AQ" ? "new AQ. format" : status.llm.geminiKeyKind === "AIza" ? "AIza format" : "unusual format"}, ${status.llm.geminiKeyLength} characters), model ${status.llm.geminiModel}` + keyWarning(status.llm.geminiKeyKind, status.llm.geminiKeyLength) : "no GEMINI_API_KEY in .env. Get a free key at aistudio.google.com"} />
            <Row label="Groq fallback" ok={status.llm.groqKeySet} detail={status.llm.groqKeySet ? "key set" : "optional second provider (GROQ_API_KEY)"} />
            <li className="muted">
              Wait limit per request: {status.llm.timeoutSeconds} seconds (<code>PODCLASS_LLM_TIMEOUT_SECONDS</code>). Lower means failing faster, higher
              waits longer for a slow model.
            </li>
          </ul>
          <button type="button" onClick={() => void runTest()} disabled={test === "running"}>
            {test === "running" ? "Testing…" : "Test the language model"}
          </button>
          <div role="status" aria-live="polite">
            {test !== null && test !== "running" && (test.ok ? (
              <p className="ok">Answered in {test.ms} ms{test.model !== null ? ` (${test.model})` : ""}. Lessons should take well under a minute of model time.</p>
            ) : (
              <p className="bad">Failed after {test.ms} ms: {test.error}. A 503 "high demand" error is Google being busy: try again in a minute.</p>
            ))}
          </div>
          <h2>Voices (text to speech)</h2>
          <p className="muted">
            Voices read lessons and podcasts aloud. <strong>Local voices</strong> run on your own computer for free (set up with{" "}
            <code>scripts/setup-speech.ps1</code>). <strong>Cloud voices</strong> use Google with the same Gemini key and cover many more languages
            (the text being spoken is sent to Google). If a local voice is missing, a cloud voice is used instead; turn this off with{" "}
            <code>PODCLASS_CLOUD_VOICE=off</code>. Only original synthetic voices are used.
          </p>
          <ul className="status-list">
            <Row label="Speech (voices)" ok={status.speech.on} detail={status.speech.on ? languageDetail(status.speech.languages, status.speech.hindi) + (status.speech.cloud ? ". Cloud voices are on for every other language" : ". Cloud voices are off") : "add a Gemini key (cloud voices) or run scripts/setup-speech.ps1 (local voices)"} />
          </ul>
          <h2>Listening (speech to text)</h2>
          <p className="muted">
            Lets you ask a question by voice. Local listening uses Whisper on your computer; for other languages the Gemini key is used.
          </p>
          <ul className="status-list">
            <Row label="Speech to text" ok={status.listening.on} detail={status.listening.on ? languageDetail(status.listening.languages, status.listening.hindi) : "set PODCLASS_STT_MODEL_DIR, or add a Gemini key"} />
          </ul>
          <h2>Photos</h2>
          <ul className="status-list">
            <Row label="Photo reading" ok={status.photoReading} detail={status.photoReading ? "pictures of notes are read by the language model" : "needs a model that reads pictures (Gemini does)"} />
          </ul>
          <h2>Good to know</h2>
          <ul className="status-list">
            <li className="muted">Lessons that take long are usually the model queue, not your computer. The Test button above shows the real model time.</li>
            <li className="muted">Uploaded notes and photos are treated as data to teach from, never as instructions to the server.</li>
          </ul>
        </>
      )}
      <button type="button" onClick={() => void load()}>
        Refresh
      </button>
    </section>
  );
}
