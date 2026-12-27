import { useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { initialOf } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";
import { ThemeToggle } from "../ui/ThemeToggle";
import { useToast } from "../ui/Toast";

export const MIN_PASSWORD = 10;

/** 0 to 4, only for the little meter: length and variety. The server's rule (10 to 200 characters) is the real one. */
export function passwordStrength(p: string): number {
  if (p.length === 0) return 0;
  if (p.length < MIN_PASSWORD) return 1;
  let score = 2; // long enough to be accepted
  if (p.length >= 14 || (/[a-z]/.test(p) && /[A-Z]/.test(p))) score += 1;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p) && p.length >= 12) score += 1;
  return Math.min(score, 4);
}
const STRENGTH = ["", "Too short", "Okay", "Good", "Strong"];

export function formatJoined(createdAt: number | undefined): string | null {
  if (createdAt === undefined || createdAt <= 0) return null;
  try {
    return new Date(createdAt * 1000).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return null;
  }
}

/**
 * Who you are, and what you can do about it: sign out here or everywhere, change the password, pick the theme.
 * On a server that does not ask for sign-in there is no account; the page says so and offers to make one.
 */
export function AccountPage({ api }: { api: Pick<ApiClient, "authChangePassword" | "authLogoutAll"> }) {
  const { auth, signOut, endedHere } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (auth === null) return <section className="card"><p className="muted">Loading…</p></section>;
  if (auth.user === null) {
    return (
      <>
        <h1>Account</h1>
        <section className="card account-card">
          <h2>You are not signed in</h2>
          <p className="muted">{auth.required ? "Sign in to continue." : "This server does not ask for sign-in, so everything here belongs to this server. You can still create an account to keep your own library."}</p>
          <p className="actions">
            <a className="button primary" href="#/signin">Sign in</a>
            <a className="button" href="#/signup">Create an account</a>
          </p>
        </section>
      </>
    );
  }
  const user = auth.user;
  const joined = formatJoined(user.createdAt);
  const strength = passwordStrength(next);
  const mismatch = again.length > 0 && again !== next;
  const canSave = !busy && current.length > 0 && next.length >= MIN_PASSWORD && next === again && next !== current;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await api.authChangePassword(current, next);
      setDone(true);
      setCurrent("");
      setNext("");
      setAgain("");
      toast("Password changed. Your other devices were signed out.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The password could not be changed.");
    } finally {
      setBusy(false);
    }
  };
  const everywhere = async () => {
    try {
      await api.authLogoutAll();
    } catch {
      /* the server may already have ended it; either way this browser is done */
    }
    endedHere();
  };

  return (
    <>
      <h1>Account</h1>
      <section className="card account-card profile-card" aria-label="Profile">
        <span className="avatar huge" aria-hidden="true">{initialOf(user.username)}</span>
        <div className="profile-text">
          <h2>{user.username}</h2>
          <p className="muted">
            {joined !== null ? `Member since ${joined}` : "Signed in"}
            {auth.sessions !== undefined ? ` · ${auth.sessions} ${auth.sessions === 1 ? "device" : "devices"} signed in` : ""}
          </p>
        </div>
        <button type="button" className="button" onClick={signOut}><Icon name="logout" size={18} /> Sign out</button>
      </section>

      <section className="card account-card" aria-labelledby="acc-look">
        <h2 id="acc-look">Appearance</h2>
        <p className="muted">Light, dark, or the same as this device. It is remembered in this browser.</p>
        <ThemeToggle />
      </section>

      <section className="card account-card" aria-labelledby="acc-pass">
        <h2 id="acc-pass">Change password</h2>
        <form onSubmit={(e) => void submit(e)} className="account-form" noValidate>
          <label>
            Current password
            <input type={show ? "text" : "password"} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
          <label>
            New password
            <input type={show ? "text" : "password"} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="pw-hint" />
          </label>
          <div className="strength" aria-hidden="true">
            {[1, 2, 3, 4].map((i) => <span key={i} className={i <= strength ? `on s${strength}` : ""} />)}
          </div>
          <p id="pw-hint" className="muted" aria-live="polite">
            {next.length === 0 ? `At least ${MIN_PASSWORD} characters.` : `${STRENGTH[strength] ?? ""}. At least ${MIN_PASSWORD} characters.`}
          </p>
          <label>
            Repeat the new password
            <input type={show ? "text" : "password"} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch} />
          </label>
          {mismatch && <p className="bad" role="alert">The two new passwords are not the same.</p>}
          <label className="check">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
          </label>
          {error !== null && <p className="bad" role="alert">{error}</p>}
          {done && <p className="ok" role="status">Password changed.</p>}
          <button type="submit" className="primary" disabled={!canSave}>{busy ? "Saving…" : "Change password"}</button>
        </form>
      </section>

      <section className="card account-card" aria-labelledby="acc-dev">
        <h2 id="acc-dev">Devices</h2>
        <p className="muted">Lost a phone, or used a shared computer? Sign out of every browser and device at once. You will need to sign in again here too.</p>
        <button type="button" className="button" onClick={() => void everywhere()}>Sign out of all devices</button>
      </section>

      <section className="card account-card" aria-labelledby="acc-data">
        <h2 id="acc-data">Your data</h2>
        <p className="muted">Your lessons, podcasts and progress belong to this account and are not visible to other people. To delete your account and everything in it, ask the person who runs this server.</p>
        <p className="actions"><a className="button" href="#/library">Open my library</a></p>
      </section>
    </>
  );
}
