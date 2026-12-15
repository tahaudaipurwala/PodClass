import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import type { AgentEvent, AgentSnapshot } from "../api/types";

type AgentApi = Pick<ApiClient, "agentCreate" | "agentSend" | "agentDecide">;

const LABEL: Record<AgentEvent["kind"], string> = {
  user: "You",
  assistant: "Agent",
  tool_call: "Agent used a tool",
  tool_result: "Tool result",
  approval_request: "Needs your approval",
  approval_decision: "Your decision",
};

const SUGGESTIONS = [
  "What can this server do right now?",
  "Show my latest lessons.",
  "Make a 5 minute podcast about Ohm's law with 2 hosts.",
];

/** The PodClass Agent: talk to it, watch every tool it uses, approve anything that costs model quota. */
export function AgentPage({ api }: { api: AgentApi }) {
  const [conversation, setConversation] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AgentSnapshot | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [snapshot]);

  async function run(work: (id: string) => Promise<AgentSnapshot>) {
    setBusy(true);
    setError(null);
    try {
      const id = conversation ?? (await api.agentCreate());
      setConversation(id);
      setSnapshot(await work(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The agent could not answer.");
    } finally {
      setBusy(false);
    }
  }

  function send(message: string) {
    const clean = message.trim();
    if (clean.length === 0 || busy) return;
    setText("");
    void run((id) => api.agentSend(id, clean));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(text);
  }

  const waiting = snapshot?.state === "awaiting_approval";

  return (
    <section className="card agent">
      <h1>PodClass Agent</h1>
      <p className="muted">
        Ask in plain words. The agent can look at your lessons and server, and make lessons or podcasts. Everything it does is listed below, and it
        asks before it uses your model quota.
      </p>
      <ol className="agent-log" aria-label="Conversation">
        {(snapshot?.events ?? []).map((e, i) => (
          <li key={i} className={`agent-event agent-${e.kind}`}>
            <strong>{LABEL[e.kind]}:</strong> <span className={e.kind === "tool_result" || e.kind === "tool_call" ? "mono" : undefined}>{e.text}</span>
          </li>
        ))}
      </ol>
      <div ref={end} />
      {waiting && snapshot?.pending && (
        <div role="group" aria-label="Approval needed" className="agent-approval">
          <p>{snapshot.pending.text}</p>
          <button type="button" disabled={busy} onClick={() => void run((id) => api.agentDecide(id, true))}>
            Approve
          </button>{" "}
          <button type="button" disabled={busy} onClick={() => void run((id) => api.agentDecide(id, false))}>
            Reject
          </button>
        </div>
      )}
      <div role="status" aria-live="polite">
        {busy && <p className="muted">The agent is working…</p>}
      </div>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {snapshot === null && (
        <p className="muted">
          Try:{" "}
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="link-button" disabled={busy} onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </p>
      )}
      <form onSubmit={submit}>
        <label htmlFor="agent-text">Message</label>
        <textarea id="agent-text" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
        <button type="submit" disabled={busy || text.trim().length === 0}>
          Send
        </button>
      </form>
    </section>
  );
}
