import { useState, type FormEvent } from "react";
import type { ApiClient } from "../api/client";
import type { AuthState } from "../api/types";

/** Sign in or create an account. Shown only when the server asks for sign-in. */
export function LoginPage({ api, onSignedIn }: { api: Pick<ApiClient, "authLogin" | "authRegister">; onSignedIn: (state: AuthState) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSignedIn(mode === "login" ? await api.authLogin(username, password) : await api.authRegister(username, password, invite));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" tabIndex={-1}>
      <section className="card">
        <h1>{mode === "login" ? "Sign in to PodClass" : "Create your account"}</h1>
        <form onSubmit={(e) => void submit(e)}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={40} />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === "register" ? 10 : 1}
            maxLength={200}
          />
          {mode === "register" && (
            <>
              <p className="muted">At least 10 characters. The first account on a new server needs no invite code; after that, ask the owner for one.</p>
              <label htmlFor="invite">Invite code (if the owner set one)</label>
              <input id="invite" name="invite" autoComplete="off" value={invite} onChange={(e) => setInvite(e.target.value)} />
            </>
          )}
          {error !== null && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p>
          <button type="button" className="link-button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "I need an account" : "I already have an account"}
          </button>
        </p>
      </section>
    </main>
  );
}
