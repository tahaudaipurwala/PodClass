import { AiSetupNote } from "../ui/AiSetup";
import { Icon, LogoMark } from "../ui/Icon";
import { useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import type { AuthState } from "../api/types";
import { MIN_PASSWORD, passwordStrength } from "./AccountPage";

const STRENGTH = ["", "Too short", "Okay", "Good", "Strong"];

/** Sign in or create an account. Shown only when the server asks for sign-in. */
export function LoginPage({ api, onSignedIn, initialMode = "login", backHref }: { api: Pick<ApiClient, "authLogin" | "authRegister">; onSignedIn: (state: AuthState) => void; initialMode?: "login" | "register"; backHref?: string }) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  // The invite field stays tucked away: most servers do not ask for one. It opens by itself when the server says it is needed.
  const [inviteOpen, setInviteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [caps, setCaps] = useState(false);
  const strength = passwordStrength(password);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSignedIn(mode === "login" ? await api.authLogin(username, password) : await api.authRegister(username, password, invite, email.trim()));
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not sign in.";
      if (/invite/i.test(message)) setInviteOpen(true);
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" tabIndex={-1} className="auth-page">
      <aside className="auth-art" aria-hidden="true">
        <span className="auth-logo"><LogoMark size={44} /> PodClass</span>
        <h2>Learn by listening, not just reading.</h2>
        <ul>
          <li><Icon name="lesson" size={20} /> Your notes become a spoken class</li>
          <li><Icon name="live" size={20} /> Talk to a character and practise out loud</li>
          <li><Icon name="quiz" size={20} /> Quizzes and a study plan that fit your exam</li>
        </ul>
        <div className="auth-why">
          <strong>Why an account?</strong>
          <span>Your library is private to you, and it is there on every device you sign in on.</span>
        </div>
        <span className="auth-wave"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
      </aside>
      <section className="card auth-card">
        {backHref !== undefined && <a className="auth-back" href={backHref}>← Back to the home page</a>}
        <h1>{mode === "login" ? "Sign in to PodClass" : "Create your account"}</h1>
        <p className="muted">{mode === "login" ? "Welcome back. Your lessons are waiting." : "It takes a minute. Your lessons stay private to you."}</p>
        <form onSubmit={(e) => void submit(e)}>
          <label htmlFor="username">{mode === "login" ? "Email or username" : "Username"}</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={mode === "login" ? 254 : 40} {...(mode === "register" ? { pattern: "[A-Za-z0-9_.\\-]{3,40}", title: "3 to 40 letters, digits, dots, dashes or underscores" } : {})} />
          {mode === "register" && (
            <>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
              <p className="muted">Used to sign in and to reset your password if you forget it. Never shown to anyone.</p>
            </>
          )}
          <label htmlFor="password">Password</label>
          <div className="password-box">
            <input
              id="password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
              onBlur={() => setCaps(false)}
              required
              minLength={mode === "register" ? 10 : 1}
              maxLength={200}
            />
            <button type="button" className="link-button show-pw" aria-pressed={show} onClick={() => setShow(!show)}>
              {show ? "Hide" : "Show"}<span className="visually-hidden"> the password</span>
            </button>
          </div>
          {mode === "login" && <p className="auth-forgot"><a href="#/forgot">Forgot password?</a></p>}
          {caps && <p className="notice" role="status">Caps Lock is on.</p>}
          {mode === "register" && password.length > 0 && (
            <>
              <div className="strength" aria-hidden="true">
                {[1, 2, 3, 4].map((i) => <span key={i} className={i <= strength ? `on s${strength}` : ""} />)}
              </div>
              <p className="muted" aria-live="polite">{STRENGTH[strength]}. {password.length >= MIN_PASSWORD ? "Long enough." : `${MIN_PASSWORD - password.length} more characters needed.`}</p>
            </>
          )}
          {mode === "register" && (
            <>
              <p className="muted">At least 10 characters.</p>
              <details className="auth-invite" open={inviteOpen} onToggle={(e) => setInviteOpen((e.currentTarget as HTMLDetailsElement).open)}>
                <summary>I have an invite code</summary>
                <label htmlFor="invite">Invite code (if the owner set one)</label>
                <input id="invite" name="invite" autoComplete="off" value={invite} onChange={(e) => setInvite(e.target.value)} />
              </details>
            </>
          )}
          {error !== null && (
            <p role="alert" className="notice notice-error">
              {error}
            </p>
          )}
          <button type="submit" className="primary start-call" disabled={busy}>
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        {mode === "register" && <AiSetupNote />}
        <p className="auth-fine muted">
          To make your lessons, the text you give PodClass is sent to the AI service the server's owner has chosen. Your password is stored only as a salted hash and is never shown to anyone.
        </p>
        <p className="auth-switch">
          <button type="button" className="link-button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "I need an account" : "I already have an account"}
          </button>
        </p>
      </section>
    </main>
  );
}
