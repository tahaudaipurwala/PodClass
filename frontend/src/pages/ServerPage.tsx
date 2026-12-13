import { useId, useState, type FormEvent } from "react";
import { getServerAddress, normalizeServerAddress, setServerAddress, testServer, type TestResult } from "../native/serverAddress";

/** Shown first in the mobile app, and from "Server" in the menu. Saves the address, then reloads the app. */
export function ServerPage({ onSaved, testImpl = testServer }: { onSaved: () => void; testImpl?: typeof testServer }) {
  const [text, setText] = useState(() => getServerAddress() ?? "");
  const [result, setResult] = useState<TestResult | "checking" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const check = normalizeServerAddress(text);
    if (!check.ok) {
      setError(check.reason);
      return;
    }
    setResult("checking");
    const tested = await testImpl(check.origin);
    setResult(tested);
    if (!tested.ok) return;
    if (!setServerAddress(check.origin)) {
      setError("This device would not keep the address. Storage may be blocked.");
      return;
    }
    onSaved();
  }

  return (
    <form className="card input-form" noValidate onSubmit={(e) => void submit(e)}>
      <h1>Connect to your PodClass server</h1>
      <p className="muted">
        PodClass keeps its brain on a server you run. Type its address once. Your API keys never leave that server; this app only needs
        the web address.
      </p>
      <label htmlFor={id}>Server address</label>
      <input
        id={id}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://podclass.example.com"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-invalid={error !== null}
      />
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result === "checking" && <p role="status">Checking the server…</p>}
      {result !== null && result !== "checking" && !result.ok && (
        <p className="error" role="alert">
          {result.message}
        </p>
      )}
      <div className="actions">
        <button className="primary" type="submit" disabled={result === "checking"}>
          Test and save
        </button>
      </div>
    </form>
  );
}
