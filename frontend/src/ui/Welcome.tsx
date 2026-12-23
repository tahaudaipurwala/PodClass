import { useState } from "react";

const KEY = "podclass.welcomed";

function seen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function remember(): void {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    /* private mode: the card simply shows again next time */
  }
}

/** A short first-run card. Shown once per browser; "Got it" hides it for good. */
export function Welcome() {
  const [open, setOpen] = useState(() => !seen());
  if (!open) return null;
  return (
    <section className="card welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome to PodClass</h2>
      <ol className="welcome-steps">
        <li>
          <strong>Add your notes.</strong> Paste text, add a photo of a page, or import a PDF.
        </li>
        <li>
          <strong>Listen.</strong> You get a spoken class you can pause, slow down or replay part by part.
        </li>
        <li>
          <strong>Check yourself.</strong> Practise out loud, take a quiz or plan the days before an exam.
        </li>
      </ol>
      <p className="muted">Everything the app says is made by an AI and can be wrong. Check important facts in your own books.</p>
      <button
        className="primary"
        onClick={() => {
          remember();
          setOpen(false);
        }}
      >
        Got it
      </button>
    </section>
  );
}
