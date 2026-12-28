import { Icon } from "./Icon";

// The order the server tries its AI services in. Mirrors the backend default (PODCLASS_LLM_ORDER).
export const AI_CHAIN = ["Groq", "Gemini", "OpenAI", "Claude", "Ollama"] as const;

/** Landing-page section: how the AI is connected, and why Ollama is the one thing everybody needs. */
export function AiSetup() {
  return (
    <section className="ai-setup" id="ai-setup" aria-labelledby="ai-setup-title">
      <h2 id="ai-setup-title">Set up your AI once. It keeps working.</h2>
      <p className="muted ai-setup-lead">
        Free AI services run out of credit or return errors now and then. PodClass moves to the next one by itself, and comes back when the first one recovers.
        The last one in the line is Ollama, which runs on your own computer, so there is always an answer.
      </p>
      <ol className="ai-chain" aria-label="The order PodClass tries AI services">
        {AI_CHAIN.map((name, i) => (
          <li key={name} className={name === "Ollama" ? "is-last" : undefined}>
            <span className="ai-chain-n">{i + 1}</span>
            <strong>{name}</strong>
            <span className="muted">{name === "Ollama" ? "On your computer. Required." : "Optional. Needs a key."}</span>
          </li>
        ))}
      </ol>
      <div className="ai-steps">
        <div className="card">
          <Icon name="download" size={22} />
          <h3>1. Install Ollama (required)</h3>
          <p className="muted">
            Download it from <a href="https://ollama.com/download" target="_blank" rel="noreferrer">ollama.com</a>, open it, then run <code>ollama pull llama3.2</code> once.
            PodClass finds the model on its own.
          </p>
        </div>
        <div className="card">
          <Icon name="key" size={22} />
          <h3>2. Add an AI key (recommended)</h3>
          <p className="muted">
            One key is enough: Groq or Gemini have free tiers. Answers are faster and better. If the key runs out, Ollama takes over and you notice nothing but speed.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Short reminder shown on the sign-up form. */
export function AiSetupNote() {
  return (
    <p className="ai-note muted">
      <strong>Before you start:</strong> install <a href="https://ollama.com/download" target="_blank" rel="noreferrer">Ollama</a> and run{" "}
      <code>ollama pull llama3.2</code>. It is the backup that keeps PodClass working when a cloud AI runs out. Adding a Groq or Gemini key as well gives a better experience.
    </p>
  );
}
