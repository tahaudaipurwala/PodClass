import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { Icon } from "./Icon";

export function initialOf(name: string): string {
  const c = Array.from(name.trim())[0];
  return c === undefined ? "?" : c.toUpperCase();
}

/**
 * The person at the top right: an avatar that opens "Account" and "Sign out". When nobody is signed in (a server that
 * does not ask for it) it is a plain "Sign in" link instead, so signing in is always one click away.
 */
export function AccountMenu() {
  const { auth, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  if (auth === null) return null;
  if (auth.user === null) {
    return <a className="button account-signin" href="#/signin">Sign in</a>;
  }
  const name = auth.user.username;
  return (
    <div className="account-menu" ref={root}>
      <button type="button" className="avatar-button" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${name}`} onClick={() => setOpen((o) => !o)}>
        <span className="avatar" aria-hidden="true">{initialOf(name)}</span>
      </button>
      {open && (
        <div className="account-pop" role="menu" aria-label="Account">
          <div className="account-pop-who">
            <span className="avatar big" aria-hidden="true">{initialOf(name)}</span>
            <div>
              <strong>{name}</strong>
              <span className="muted">Signed in</span>
            </div>
          </div>
          <a role="menuitem" href="#/account" onClick={() => setOpen(false)}><Icon name="user" size={18} /> Account</a>
          <a role="menuitem" href="#/settings" onClick={() => setOpen(false)}><Icon name="settings" size={18} /> Settings</a>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); signOut(); }}><Icon name="logout" size={18} /> Sign out</button>
        </div>
      )}
    </div>
  );
}
