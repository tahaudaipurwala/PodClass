import { useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import { Icon, LogoMark } from "../ui/Icon";
import { MIN_PASSWORD, passwordStrength } from "./AccountPage";

const STRENGTH = ["", "Too short", "Okay", "Good", "Strong"];

/** The token in "#/reset?token=…" (64 hex characters), or "" when the link was cut or edited. */
export function tokenFromHash(hash: string): string {
  const query = hash.split("?")[1] ?? "";
  const token = new URLSearchParams(query).get("token") ?? "";
  return /^[0-9a-f]{64}$/.test(token) ? token : "";
}

function Frame({ children, backHref }: { children: React.ReactNode; backHref: string }) {
  return (
    <main id="main" tabIndex={-1} className="auth-page">
      <aside className="auth-art" aria-hidden="true">
        <span className="auth-logo"><LogoMark size={44} /> PodClass</span>
        <h2>Back in a minute.</h2>
        <ul>
          <li><Icon name="lesson" size={20} /> Your lessons and progress are still here</li>
          <li><Icon name="claims" size={20} /> The link we email works once, for an hour</li>
        </ul>
        <span className="auth-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
      </aside>
      <section className="card auth-card">
        <a className="auth-back" href={backHref}>← Back to sign in</a>
        {children}
      </section>
    </main>
  );
}

/** "Forgot password": asks for the email and says the same thing whether or not an account has it. */
export function ForgotPasswordPage({ api }: { api: Pick<ApiClient, "authForgot"> }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.authForgot(email.trim());
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame backHref="#/signin">
      <h1>Forgot your password?</h1>
      {sent ? (
        <>
          <p role="status" className="notice">
            If an account uses <strong>{email.trim()}</strong>, an email with a link to choose a new password is on its way. It can take a minute; check the spam folder too.
          </p>
          <p className="muted">The link works once and expires in an hour. You can close this page.</p>
        </>
      ) : (
        <>
          <p className="muted">Type the email you signed up with. We will send you a link to choose a new password.</p>
          <form onSubmit={(e) => void submit(e)}>
            <label htmlFor="forgot-email">Email</label>
            <input id="forgot-email" name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
            {error !== null && <p role="alert" className="notice notice-error">{error}</p>}
            <button type="submit" className="primary start-call" disabled={busy}>Send me the link</button>
          </form>
        </>
      )}
    </Frame>
  );
}

/** Opened from the emailed link: choose the new password. */
export function ResetPasswordPage({ api, token }: { api: Pick<ApiClient, "authReset">; token: string }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = passwordStrength(password);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== again) {
      setError("The two passwords are not the same.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.authReset(token, password);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the password.");
    } finally {
      setBusy(false);
    }
  }

  if (token === "") {
    return (
      <Frame backHref="#/signin">
        <h1>This link is not complete</h1>
        <p role="alert" className="notice notice-error">The reset link was cut off or changed. Open it again from the email, or ask for a new one.</p>
        <p><a className="button primary" href="#/forgot">Send me a new link</a></p>
      </Frame>
    );
  }
  if (done) {
    return (
      <Frame backHref="#/signin">
        <h1>Password changed</h1>
        <p role="status" className="notice">Your new password is set, and every other device was signed out. Sign in with it now.</p>
        <p><a className="button primary" href="#/signin">Sign in</a></p>
      </Frame>
    );
  }
  return (
    <Frame backHref="#/signin">
      <h1>Choose a new password</h1>
      <p className="muted">At least {MIN_PASSWORD} characters.</p>
      <form onSubmit={(e) => void submit(e)}>
        <label htmlFor="new-password">New password</label>
        <div className="password-box">
          <input id="new-password" name="new-password" type={show ? "text" : "password"} autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN_PASSWORD} maxLength={200} />
          <button type="button" className="link-button show-pw" aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? "Hide" : "Show"}<span className="visually-hidden"> the password</span>
          </button>
        </div>
        {password.length > 0 && (
          <>
            <div className="strength" aria-hidden="true">
              {[1, 2, 3, 4].map((i) => <span key={i} className={i <= strength ? `on s${strength}` : ""} />)}
            </div>
            <p className="muted" aria-live="polite">{STRENGTH[strength]}. {password.length >= MIN_PASSWORD ? "Long enough." : `${MIN_PASSWORD - password.length} more characters needed.`}</p>
          </>
        )}
        <label htmlFor="again-password">Type it again</label>
        <input id="again-password" name="again-password" type={show ? "text" : "password"} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required maxLength={200} />
        {error !== null && <p role="alert" className="notice notice-error">{error}</p>}
        <button type="submit" className="primary start-call" disabled={busy}>Save the new password</button>
      </form>
    </Frame>
  );
}
