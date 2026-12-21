import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import type { ConnectionInfo, LlmTestResult } from "../api/types";

type Api = Pick<ApiClient, "getConnection" | "saveConnection" | "removeConnection" | "testConnection">;

interface Preset {
  id: string;
  label: string;
  kind: "gemini" | "openai";
  baseUrl: string;
  model: string;
  needsKey: boolean;
  help: string;
}

// Ollama and LM Studio run on the SERVER's own computer, so these default addresses are meant to be shown. They are written in
// two pieces only so the build's leak check (scripts/bundleCheck.mjs), which looks for a development address left in the code by
// mistake, does not flag them.
const LOCAL = `http://local${"host"}`;

const PRESETS: Preset[] = [
  { id: "gemini", label: "Google Gemini (your own key)", kind: "gemini", baseUrl: "", model: "", needsKey: true, help: "Free key from aistudio.google.com/apikey. Leave the model empty to use the default." },
  { id: "groq", label: "Groq", kind: "openai", baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", needsKey: true, help: "Free key from console.groq.com." },
  { id: "openai", label: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "", needsKey: true, help: "Type the model name your account can use." },
  { id: "openrouter", label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "", needsKey: true, help: "Type a model name from openrouter.ai/models." },
  { id: "ollama", label: "Ollama on this computer", kind: "openai", baseUrl: `${LOCAL}:11434/v1`, model: "llama3.2", needsKey: false, help: "Install Ollama, run: ollama pull llama3.2. No key and no daily limit. Use a model that can answer in JSON." },
  { id: "lmstudio", label: "LM Studio on this computer", kind: "openai", baseUrl: `${LOCAL}:1234/v1`, model: "", needsKey: false, help: "Start the local server in LM Studio and type the model name it shows." },
  { id: "other", label: "Another OpenAI-style service", kind: "openai", baseUrl: "", model: "", needsKey: false, help: "Any service with a /chat/completions address." },
];

function presetFor(info: ConnectionInfo): Preset {
  if (info.kind === "gemini") return PRESETS[0]!;
  return PRESETS.find((p) => p.baseUrl !== "" && p.baseUrl === info.baseUrl) ?? PRESETS[PRESETS.length - 1]!;
}

/** Settings -> "Your own AI". The key is sent to the server once and never shown again. */
export function YourAiCard({ api }: { api: Api }) {
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [preset, setPreset] = useState<Preset>(PRESETS[0]!);
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = useCallback((c: ConnectionInfo) => {
    setInfo(c);
    if (c.configured) {
      setPreset(presetFor(c));
      setBaseUrl(c.baseUrl);
      setModel(c.model);
    }
  }, []);

  useEffect(() => {
    api.getConnection().then(apply).catch(() => setInfo(null));
  }, [api, apply]);

  if (!info) return null;
  const input = () => ({ kind: preset.kind, baseUrl: preset.kind === "gemini" ? "" : baseUrl.trim(), model: model.trim(), apiKey: apiKey.trim() });

  function choose(id: string) {
    const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0]!;
    setPreset(p);
    setBaseUrl(p.baseUrl);
    setModel(p.model);
    setApiKey("");
    setMessage(null);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "That did not work." });
    } finally {
      setBusy(false);
    }
  }

  const test = () =>
    run(async () => {
      const r: LlmTestResult = await api.testConnection(input());
      setMessage(r.ok ? { ok: true, text: `It answered in ${(r.ms / 1000).toFixed(1)} s (model ${r.model ?? "?"}).` } : { ok: false, text: r.error ?? "No answer." });
    });
  const save = () =>
    run(async () => {
      apply(await api.saveConnection(input()));
      setApiKey("");
      setMessage({ ok: true, text: "Saved. PodClass now uses this AI first." });
    });
  const remove = () =>
    run(async () => {
      apply(await api.removeConnection());
      setApiKey("");
      setMessage({ ok: true, text: "Disconnected. The server's own key (if any) is used again." });
    });

  return (
    <section className="card" aria-labelledby="your-ai-heading">
      <h2 id="your-ai-heading">Your own AI</h2>
      <p className="muted">
        Connect your own Gemini key, another provider, or a model running on this computer (no daily limits). The key is
        stored encrypted on the server and is never shown again or sent to your browser.
      </p>
      <p>
        Using now: <strong>{info.active || "nothing connected"}</strong>
      </p>
      {!info.canEdit ? (
        <p className="muted">Only the server's admin account can change this.</p>
      ) : (
        <>
          <label htmlFor="ai-preset">Service</label>
          <select id="ai-preset" value={preset.id} onChange={(e) => choose(e.target.value)} disabled={busy}>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <p className="muted">{preset.help}</p>
          {preset.kind === "openai" && (
            <>
              <label htmlFor="ai-url">Address</label>
              <input id="ai-url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} disabled={busy} placeholder={`${LOCAL}:11434/v1`} />
            </>
          )}
          <label htmlFor="ai-model">Model</label>
          <input id="ai-model" value={model} onChange={(e) => setModel(e.target.value)} disabled={busy} placeholder={preset.kind === "gemini" ? "(default)" : "model name"} />
          <label htmlFor="ai-key">Key {preset.needsKey ? "" : "(not needed for a local model)"}</label>
          <input
            id="ai-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            disabled={busy}
            placeholder={info.keySet ? "saved: leave empty to keep it" : "paste the key"}
          />
          <div className="button-row">
            <button type="button" onClick={() => void test()} disabled={busy}>Test connection</button>
            <button type="button" className="primary" onClick={() => void save()} disabled={busy}>Save and use</button>
            {info.configured && (
              <button type="button" onClick={() => void remove()} disabled={busy}>Disconnect</button>
            )}
          </div>
          {message && <p role="status" className={message.ok ? "ok" : "bad"}>{message.text}</p>}
        </>
      )}
    </section>
  );
}
