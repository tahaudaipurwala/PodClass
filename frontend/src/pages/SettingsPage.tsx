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

  return (
    <section className="card">
      <h1>Settings and status</h1>
      <p className="muted">
        This page shows what your PodClass server can do. API keys live only in the server's <code>.env</code> file and are never shown or sent here.
      </p>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {status !== null && (
        <>
          <h2>Language model</h2>
          <ul className="status-list">
            <Row label="Gemini" ok={status.llm.geminiKeySet} detail={status.llm.geminiKeySet ? `key set (${status.llm.geminiKeyKind === "AQ" ? "new AQ. format" : status.llm.geminiKeyKind === "AIza" ? "AIza format" : "unusual format"}, ${status.llm.geminiKeyLength} characters), model ${status.llm.geminiModel}` + keyWarning(status.llm.geminiKeyKind, status.llm.geminiKeyLength) : "no GEMINI_API_KEY in .env"} />
            <Row label="Groq fallback" ok={status.llm.groqKeySet} detail={status.llm.groqKeySet ? "key set" : "optional"} />
            <li className="muted">Wait limit per request: {status.llm.timeoutSeconds} seconds (PODCLASS_LLM_TIMEOUT_SECONDS).</li>
          </ul>
          <button type="button" onClick={() => void runTest()} disabled={test === "running"}>
            {test === "running" ? "Testing…" : "Test the language model"}
          </button>
          <div role="status" aria-live="polite">
            {test !== null && test !== "running" && (test.ok ? (
              <p className="ok">Answered in {test.ms} ms{test.model !== null ? ` (${test.model})` : ""}.</p>
            ) : (
              <p className="bad">Failed after {test.ms} ms: {test.error}</p>
            ))}
          </div>
          <h2>Voices and listening</h2>
          <ul className="status-list">
            <Row label="Speech (voices)" ok={status.speech.on} detail={status.speech.on ? languageDetail(status.speech.languages, status.speech.hindi) + (status.speech.cloud ? ". Japanese, Chinese, Korean, Arabic and more use Google cloud voices (the text is sent to Google; PODCLASS_CLOUD_VOICE=off turns this off)" : "") : "run scripts/setup-speech.ps1, then rebuild with speech"} />
            <Row label="Speech to text" ok={status.listening.on} detail={status.listening.on ? languageDetail(status.listening.languages, status.listening.hindi) : "set PODCLASS_STT_MODEL_DIR"} />
            <Row label="Photo reading" ok={status.photoReading} detail={status.photoReading ? "uses the language model" : "needs a model that reads pictures"} />
          </ul>
        </>
      )}
      <button type="button" onClick={() => void load()}>
        Refresh
      </button>
    </section>
  );
}
