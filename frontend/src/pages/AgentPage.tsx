import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import type { AgentEvent, AgentSnapshot } from "../api/types";
import { Icon } from "../ui/Icon";

type AgentApi = Pick<ApiClient, "agentCreate" | "agentSend" | "agentDecide">;

const LABEL: Record<AgentEvent["kind"], string> = {
  user: "You",
  assistant: "Agent",
  tool_call: "Agent used a tool",
  tool_result: "Tool result",
  approval_request: "Needs your approval",
  approval_decision: "Your decision",
};

const SUGGESTION_GROUPS: { title: string; items: string[] }[] = [
  { title: "Look around", items: ["What can this server do right now?", "Show my latest lessons.", "Which languages and voices can you use?"] },
  { title: "Make something", items: ["Make a 5 minute podcast about Ohm's law with 2 hosts.", "Teach me photosynthesis in German at beginner level."] },
  { title: "Study", items: ["What is due for review today?", "Quiz me on my latest lesson."] },
];

/** The PodClass Agent: talk to it, watch every tool it uses, approve anything that costs model quota. */
export function AgentPage({ api }: { api: AgentApi }) {
  const [conversation, setConversation] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AgentSnapshot | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!busy) {
      setSeconds(0);
      return;
    }
    const t = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [busy]);

  function newConversation() {
    setConversation(null);
    setSnapshot(null);
    setError(null);
    setText("");
  }

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [snapshot]);

  async function run(work: (id: string) => Promise<AgentSnapshot>) {
    setBusy(true);
    setError(null);
    const mine = new AbortController();
    controller.current = mine;
    try {
      const id = conversation ?? (await api.agentCreate());
      setConversation(id);
      const next = await work(id);
      if (!mine.signal.aborted) setSnapshot(next);
    } catch (e) {
      if (!mine.signal.aborted) setError(e instanceof Error ? e.message : "The agent could not answer.");
    } finally {
      if (controller.current === mine) setBusy(false);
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
  const events = snapshot?.events ?? [];

  return (
    <section className="agent chat-page">
      <header className="chat-head">
        <div className="chat-title">
          <span className="agent-badge" aria-hidden="true"><Icon name="spark" size={20} /></span>
          <div>
            <h1>PodClass Agent</h1>
            <p className="muted">Looks at your lessons and server, and makes lessons or podcasts. It asks before it uses your model quota.</p>
          </div>
        </div>
        {snapshot !== null && (
          <button type="button" disabled={busy} onClick={newConversation}>
            <Icon name="spark" size={18} /> New conversation
          </button>
        )}
      </header>

      {snapshot === null && (
        <div className="chat-empty agent-suggestions">
          <h2>What can I do for you?</h2>
          <p className="muted">Pick one to start, or type your own message below.</p>
          <div className="suggestion-grid">
            {SUGGESTION_GROUPS.map((g) => (
              <div key={g.title} className="suggestion-group">
                <strong>{g.title}</strong>
                {g.items.map((item) => (
                  <button key={item} type="button" className="suggestion" disabled={busy} onClick={() => send(item)}>
                    {item}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <ol className="agent-log bubble-thread" aria-label="Conversation">
        {events.map((e, i) =>
          e.kind === "tool_call" || e.kind === "tool_result" ? (
            <li key={i} className={`agent-event agent-${e.kind} tool-chip`}>
              <strong>{LABEL[e.kind]}:</strong> <span className="mono">{e.text}</span>
            </li>
          ) : (
            <li key={i} className={`agent-event agent-${e.kind} bubble ${e.kind === "user" || e.kind === "approval_decision" ? "bubble-me" : "bubble-them"}`}>
              <strong>{LABEL[e.kind]}</strong>
              <span>{e.text}</span>
            </li>
          ),
        )}
      </ol>
      <div ref={end} />
      {waiting && snapshot?.pending && (
        <div role="group" aria-label="Approval needed" className="agent-approval">
          <p>{snapshot.pending.text}</p>
          <div className="row">
            <button type="button" className="primary" disabled={busy} onClick={() => void run((id) => api.agentDecide(id, true))}>
              Approve
            </button>
            <button type="button" disabled={busy} onClick={() => void run((id) => api.agentDecide(id, false))}>
              Reject
            </button>
          </div>
        </div>
      )}
      <div role="status" aria-live="polite">
        {busy && (
          <p className="typing">
            <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
            The agent is working… {seconds}s{seconds > 20 ? " (a busy model can take a little longer; it retries on its own)" : ""}
            <button type="button" className="link-button" onClick={() => { controller.current?.abort(); setBusy(false); setError("Stopped. You can send your message again."); }}>Stop</button>
          </p>
        )}
      </div>
      {error !== null && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="composer chat-composer">
        <label htmlFor="agent-text" className="visually-hidden">Message</label>
        <div className="composer-box">
        <textarea id="agent-text" rows={1} maxLength={4000} value={text} placeholder="Message the agent…" onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 192)}px`;
          }}
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <button type="submit" className="primary send" aria-label="Send" disabled={busy || text.trim().length === 0}>
          <Icon name="send" size={20} />
        </button>
        </div>
        <p className="muted composer-hint">Enter sends. Shift+Enter adds a new line.</p>
      </form>
    </section>
  );
}
