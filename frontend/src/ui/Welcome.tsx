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
    <section className="welcome-bar" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome to PodClass</h2>
      <div className="welcome-row">
        <ol className="welcome-pills">
          <li><b>1</b> Add notes, a photo or a PDF</li>
          <li><b>2</b> Listen, part by part</li>
          <li><b>3</b> Quiz yourself</li>
        </ol>
        <p className="muted welcome-fine">Made by an AI and can be wrong. Check important facts.</p>
      </div>
      <button
        className="welcome-ok"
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
