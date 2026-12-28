import { useToast } from "../ui/Toast";
import { useAuth } from "../auth/AuthContext";
import { initialOf } from "../ui/AccountMenu";
import { useCallback, useEffect, useState } from "react";
import { YourAiCard } from "./YourAiCard";
import type { ApiClient } from "../api/client";
import type { CallRecord, UsageRow, DiagnoseStep, LlmTestResult, ServerStatus } from "../api/types";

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
    return `${codes.length} ${codes.length === 1 ? "language" : "languages"}: ${shown.join(", ")}${codes.length > 12 ? ", …" : ""}`;
  }
  return hindi ? "English and Hindi" : "English only";
}

export function SettingsPage({ api }: { api: Pick<ApiClient, "getStatus" | "testLlm"> & Partial<Pick<ApiClient, "getRecentCalls" | "getUsage" | "diagnose" | "getConnection" | "saveConnection" | "removeConnection" | "testConnection">> }) {
  const toast = useToast();
  const { auth, signOut } = useAuth();
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  type Check = { step: string; label: string; state: "wait" | "run" | "done"; result?: DiagnoseStep };
  const [checks, setChecks] = useState<Check[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [test, setTest] = useState<LlmTestResult | "running" | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await api.getStatus());
      if (api.getRecentCalls) setCalls(await api.getRecentCalls().catch(() => []));
      if (api.getUsage) setUsage(await api.getUsage().catch(() => []));
    } catch (e) {
      setStatus(null);
      setError(e instanceof Error ? e.message : "Could not read the server status.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runTest(kind: "quick" | "long" | "json" = "quick") {
    setTest("running");
    try {
      setTest(await api.testLlm(undefined, kind));
      if (api.getRecentCalls) setCalls(await api.getRecentCalls().catch(() => []));
    } catch (e) {
      setTest({ ok: false, ms: 0, model: null, error: e instanceof Error ? e.message : "The test failed." });
    }
  }

  const CHECKS: [string, string][] = [
    ["key", "Google accepts the key"],
    ["quick", "Short answer"],
    ["long", "Long answer (lesson size)"],
    ["json", "Structured answer"],
    ["lesson", "A real lesson (same request as the Lesson page)"],
    ["podcast", "A real 3-host podcast script"],
    ["voice", "Default voice speaks"],
    ["cloudvoice", "Google cloud voice speaks"],
  ];

  async function runChecks() {
    if (!api.diagnose) return;
    const list: Check[] = CHECKS.map(([step, label]) => ({ step, label, state: "wait" }));
    setChecks(list);
    for (let i = 0; i < list.length; i += 1) {
      list[i] = { ...list[i]!, state: "run" };
      setChecks([...list]);
      let result: DiagnoseStep;
      try {
        result = await api.diagnose(list[i]!.step);
      } catch (e) {
        result = { step: list[i]!.step, ok: false, ms: 0, detail: e instanceof Error ? e.message : "The call failed.", hint: "The PodClass server did not answer. Is it running?" };
      }
      list[i] = { ...list[i]!, state: "done", result };
      setChecks([...list]);
    }
    if (api.getRecentCalls) setCalls(await api.getRecentCalls().catch(() => []));
  }

  function reportText(): string {
    return checks
      .map((c) => `${c.label}: ${c.result ? (c.result.ok ? "OK" : "FAILED") : "not run"} (${c.result ? (c.result.ms / 1000).toFixed(1) : "-"} s) ${c.result?.detail ?? ""}`)
      .join("\n");
  }

  const ready = status === null ? null : {
    lessons: status.llm.geminiKeySet || status.llm.groqKeySet,
    voices: status.speech.on,
    listening: status.listening.on,
    photos: status.photoReading,
  };
  const flag = (ok: boolean) => <span className={ok ? "ok" : "bad"}>{ok ? "ready" : "not ready"}</span>;

  const pill = (ok: boolean, yes = "Ready", no = "Needs attention") => <span className={`pill ${ok ? "pill-ok" : "pill-bad"}`}>{ok ? yes : no}</span>;

  return (
    <div className="settings">
      <header className="settings-head">
        <h1>Settings</h1>
        <p className="muted">
          What this server can do right now, and how to change it. Changes go in <code>backend/.env</code>, then restart the server. Keys stay on the
          server and are never shown here.
        </p>
        <button type="button" onClick={() => void load()}>
          Refresh
        </button>
      </header>
        {auth !== null && (
          <section className="card settings-account" aria-label="Your account">
            {auth.user !== null ? (
              <>
                <span className="avatar big" aria-hidden="true">{initialOf(auth.user.username)}</span>
                <div className="settings-account-text">
                  <strong>{auth.user.username}</strong>
                  <span className="muted">Signed in on this device</span>
                </div>
                <a className="button" href="#/account">Manage account</a>
                <button type="button" className="button" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <>
                <div className="settings-account-text">
                  <strong>Not signed in</strong>
                  <span className="muted">Sign in to keep your own library and use PodClass on your other devices.</span>
                </div>
                <a className="button primary" href="#/signin">Sign in</a>
                <a className="button" href="#/signup">Create account</a>
              </>
            )}
          </section>
        )}
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {ready !== null && status !== null && (
        <>
          <div className="settings-tiles" aria-label="Summary">
            <div className="tile"><span>Lessons and podcasts</span>{pill(ready.lessons)}</div>
            <div className="tile"><span>Voices</span>{pill(ready.voices)}</div>
            <div className="tile"><span>Listening</span>{pill(ready.listening)}</div>
            <div className="tile"><span>Photos</span>{pill(ready.photos)}</div>
          </div>

          <div className="settings-grid">
            <section className="card">
              <h2>Language model {pill(ready.lessons)}</h2>
              <p className="muted">Writes lessons, podcast scripts and agent answers (Google Gemini). If one model is busy it retries, then uses a backup model.</p>
              <ul className="status-list">
                <Row label="Gemini" ok={status.llm.geminiKeySet} detail={status.llm.geminiKeySet ? `key set (${status.llm.geminiKeyKind === "AQ" ? "new AQ. format" : status.llm.geminiKeyKind === "AIza" ? "AIza format" : "unusual format"}, ${status.llm.geminiKeyLength} characters), model ${status.llm.geminiModel}` + keyWarning(status.llm.geminiKeyKind, status.llm.geminiKeyLength) : "no Gemini key in the .env file. Get a free key at aistudio.google.com"} />
                <Row label="Groq fallback" ok={status.llm.groqKeySet} detail={status.llm.groqKeySet ? "key set" : "optional second provider: run .\\scripts\\set-key.ps1 groq"} />
              </ul>
              {status.llm.health && status.llm.health.length > 0 && (
                <div className="provider-chain" aria-label="AI providers in order">
                  <strong>AI providers, in the order they are asked</strong>
                  <ol>
                    {status.llm.health.map((h) => (
                      <li key={h.name}>
                        <span className={h.ready ? "ok" : "bad"}>{h.ready ? "Ready" : `Resting ${h.cooldownSeconds} s`}</span> {h.name}
                        {!h.ready && h.lastError !== "" && <span className="muted"> ({h.lastError})</span>}
                      </li>
                    ))}
                  </ol>
                  <p className="muted">
                    With two or more, PodClass switches by itself: a slow one is raced after about 10 seconds, and one that fails rests for up to 90 seconds.
                    Add more with <code>.\scripts\set-key.ps1 claude</code>, <code>openai</code>, <code>groq</code> or <code>ollama</code>.
                  </p>
                </div>
              )}
              <p className="muted">Wait limit per call: {status.llm.timeoutSeconds} s (<code>PODCLASS_LLM_TIMEOUT_SECONDS</code>).</p>
              <p className="muted">Three tests find where a slowdown is: quick (one word), long (a lesson-sized answer) and structured (the format lessons use).</p>
              <div className="button-row">
                <button type="button" onClick={() => void runTest("quick")} disabled={test === "running"}>
                  {test === "running" ? "Testing…" : "Quick test"}
                </button>{" "}
                <button type="button" onClick={() => void runTest("long")} disabled={test === "running"}>
                  Long answer test
                </button>{" "}
                <button type="button" onClick={() => void runTest("json")} disabled={test === "running"}>
                  Structured test
                </button>
              </div>
              <div role="status" aria-live="polite">
                {test !== null && test !== "running" && (test.ok ? (
                  <p className="ok">Answered in {test.ms} ms{test.model !== null ? ` (${test.model})` : ""}.</p>
                ) : (
                  <p className="bad">Failed after {test.ms} ms: {test.error}. A 503 "high demand" error is Google being busy: try again in a minute.</p>
                ))}
              </div>
            </section>

            <section className="card">
              <h2>Voices {pill(ready.voices)}</h2>
              <p className="muted">
                <strong>Local</strong> voices run on your computer, free (<code>scripts/setup-speech.ps1</code>). <strong>Cloud</strong> voices use your
                Gemini key and cover every language (the spoken text goes to Google). Cloud voices fill in wherever no local voice exists; switch them
                off with <code>PODCLASS_CLOUD_VOICE=off</code>. Only original synthetic voices are used.
              </p>
              <ul className="status-list">
                <Row label="Speech" ok={status.speech.on} detail={status.speech.on ? languageDetail(status.speech.languages, status.speech.hindi) + (status.speech.cloud ? ". Cloud voices on" : ". Cloud voices off") : "add a Gemini key or run scripts/setup-speech.ps1"} />
              </ul>
            </section>

            <section className="card">
              <h2>Listening {pill(ready.listening)}</h2>
              <p className="muted">Lets you ask questions by voice. Whisper on your computer first; the Gemini key for other languages.</p>
              <ul className="status-list">
                <Row label="Speech to text" ok={status.listening.on} detail={status.listening.on ? languageDetail(status.listening.languages, status.listening.hindi) : "set PODCLASS_STT_MODEL_DIR, or add a Gemini key"} />
              </ul>
            </section>

            <section className="card">
              <h2>Photos {pill(ready.photos)}</h2>
              <p className="muted">Pictures of notes are read by the language model. Uploaded notes are only ever treated as material to teach from.</p>
            </section>
          </div>

          <section className="card">
            <h2>Check everything</h2>
            <p className="muted">
              Runs one real, timed call for each part, in order, and says in plain words what is wrong. It uses a little of your Google quota and can take a
              few minutes if Google is slow. If something fails, press Copy report and send it to the developer.
            </p>
            <button type="button" onClick={() => void runChecks()} disabled={checks.some((c) => c.state === "run")}>
              {checks.some((c) => c.state === "run") ? "Checking…" : "Check everything"}
            </button>{" "}
            {checks.length > 0 && (
              <button type="button" onClick={() => void navigator.clipboard?.writeText(reportText())?.then(() => toast("Report copied. Paste it into a message to the developer."), () => toast("Could not copy. Select the table and copy it by hand.", "error"))}>
                Copy report
              </button>
            )}
            {checks.length > 0 && (
              <table className="calls">
                <thead>
                  <tr><th>Part</th><th>Result</th><th>Took</th><th>What it means</th></tr>
                </thead>
                <tbody>
                  {checks.map((c) => (
                    <tr key={c.step}>
                      <td data-label="Part">{c.label}</td>
                      <td data-label="Result" className={c.result ? (c.result.ok ? "ok" : "bad") : "muted"}>{c.state === "wait" ? "waiting" : c.state === "run" ? "checking…" : c.result?.ok ? "works" : "failed"}</td>
                      <td data-label="Took">{c.result ? `${(c.result.ms / 1000).toFixed(1)} s` : ""}</td>
                      <td data-label="What it means">{c.result ? `${c.result.detail}${c.result.hint ? ` ${c.result.hint}` : ""}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {api.getConnection && api.saveConnection && api.removeConnection && api.testConnection && (
            <YourAiCard api={{ getConnection: api.getConnection, saveConnection: api.saveConnection, removeConnection: api.removeConnection, testConnection: api.testConnection }} />
          )}

          <section className="card">
            <h2>Google requests used today</h2>
            <p className="muted">
              A free Google key allows only a small number of requests per day for each model (cloud voices: about 10). The
              day ends at midnight Pacific time. Voices that run on this computer have no limit.
            </p>
            {usage.length === 0 ? (
              <p className="muted">Nothing used yet today.</p>
            ) : (
              <table className="calls">
                <thead>
                  <tr><th>What</th><th>Model</th><th>Used today</th><th>Daily limit</th></tr>
                </thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={`${u.kind}-${u.model}`}>
                      <td data-label="What">{u.kind}</td>
                      <td data-label="Model">{u.model}</td>
                      <td data-label="Used today">{u.used}</td>
                      <td data-label="Daily limit" className={u.exhausted ? "bad" : undefined}>
                        {u.exhausted ? "used up" : u.limit !== null ? `${u.limit - u.used} left of ${u.limit}` : "not stated by Google"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <h2>Recent Google calls</h2>
            <p className="muted">The last calls this server made and how long each took. If a lesson feels slow, this shows which call waited, which model, and why (for example HTTP 429 = rate limit, 503 = busy).</p>
            {calls.length === 0 ? (
              <p className="muted">No calls yet. Make a lesson, then press Refresh.</p>
            ) : (
              <table className="calls">
                <thead>
                  <tr><th>Time</th><th>Kind</th><th>Model</th><th>Result</th><th>Took</th></tr>
                </thead>
                <tbody>
                  {calls.slice(0, 25).map((c, i) => (
                    <tr key={`${c.at}-${i}`}>
                      <td data-label="Time">{new Date(c.at).toLocaleTimeString()}</td>
                      <td data-label="Kind">{c.kind}</td>
                      <td data-label="Model">{c.target}</td>
                      <td data-label="Result" className={c.outcome === "ok" ? "ok" : "bad"}>{c.outcome}</td>
                      <td data-label="Took">{(c.ms / 1000).toFixed(1)} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
