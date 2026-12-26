import { useState } from "react";
import type { ApiClient } from "../api/client";
import type { ClaimCheck, ClaimVerdict } from "../api/types";

type Api = Pick<ApiClient, "checkClaims">;

const VERDICT: Record<ClaimVerdict, { icon: string; text: string }> = {
  supported: { icon: "✔", text: "Supported by your source" },
  contradicted: { icon: "✖", text: "Contradicted by your source" },
  not_found: { icon: "?", text: "Not found in your source" },
  unchecked: { icon: "•", text: "Not checked (no source)" },
};

/** Paste a text, optionally paste the source it should agree with, and see each claim checked against that source. */
export function ClaimsPage({ api }: { api: Api }) {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimCheck | null>(null);

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.checkClaims(text, source, "en"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Check claims</h1>
      <p className="muted">
        Paste a text (an article, or an AI answer). Paste the source it should agree with, and every claim is compared with that source and
        backed by a quote from it that the server checks is really there. Without a source nothing can be called true or false: you only get
        what to look up.
      </p>
      <div className="claims-split">
      <div className="card claims-in">
      <label htmlFor="claims-text">Text to check</label>
      <textarea id="claims-text" rows={7} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
      <label htmlFor="claims-source">Source to check it against (optional)</label>
      <textarea id="claims-source" rows={7} maxLength={12000} value={source} onChange={(e) => setSource(e.target.value)} disabled={busy} />
      <button type="button" className="primary" onClick={() => void check()} disabled={busy || text.trim() === ""}>{busy ? "Checking…" : "Check the claims"}</button>
      </div>
      <div className="card claims-out" aria-live="polite">
      {error && <p role="alert">{error}</p>}
      {!result && !error && <div className="empty"><p className="muted">The evidence appears here: each claim with a verdict and the quote from your source that backs it.</p></div>}
      {result && (
        <div>
          <h2>{result.claims.length === 0 ? "No checkable claims found" : `${result.claims.length} claims`}</h2>
          {!result.checkedAgainstSource && result.claims.length > 0 && <p role="status">No source was given, so none of these is confirmed or refuted.</p>}
          <ol>
            {result.claims.map((c, i) => (
              <li key={i} className="claim-card" data-verdict={c.verdict}>
                <p><strong>{VERDICT[c.verdict].icon} {VERDICT[c.verdict].text}.</strong> {c.claim}</p>
                {c.quote && <blockquote>“{c.quote}”</blockquote>}
                {c.note && <p className="muted">{c.note}</p>}
              </li>
            ))}
          </ol>
          <p className="muted">A quote that exists can still be taken out of context, and the AI can miss a claim. Read the source yourself for anything important.</p>
        </div>
      )}
      </div>
      </div>
    </section>
  );
}
