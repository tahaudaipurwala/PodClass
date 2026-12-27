import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { initialOf } from "./AccountMenu";
import { Icon } from "./Icon";
import { MORE, PRIMARY, type NavItem } from "./nav";
import { useMediaQuery } from "./useMediaQuery";

const KEY = "podclass.sidebar";
export const SIDEBAR_QUERY = "(min-width: 1360px)";

function read(): boolean {
  try { return window.localStorage.getItem(KEY) === "collapsed"; } catch { return false; }
}

/**
 * A left sidebar for wide screens that holds every place in the app. It folds down to icons (the choice is
 * remembered in this browser). Phones keep the bottom tab bar; this is not rendered there.
 */
export function AppSidebar({ current }: { current: (key: string) => { "aria-current"?: "page" } }) {
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const { auth, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState(read);
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try { window.localStorage.setItem(KEY, c ? "expanded" : "collapsed"); } catch { /* private mode: it just will not be remembered */ }
      return !c;
    });
  }, []);
  useEffect(() => {
    if (!wide) return;
    document.documentElement.setAttribute("data-sidebar", collapsed ? "collapsed" : "expanded");
    return () => document.documentElement.removeAttribute("data-sidebar");
  }, [wide, collapsed]);
  useEffect(() => {
    if (!wide) return;
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") { e.preventDefault(); toggle(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [wide, toggle]);
  if (!wide) return null;
  const item = (i: NavItem) => (
    <li key={i.key}>
      <a href={i.href} className="side-link" title={collapsed ? i.label : undefined} {...current(i.key)}>
        <Icon name={i.icon} />
        <span className="side-text">{i.label}</span>
      </a>
    </li>
  );
  return (
    <aside className={`sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Sidebar">
      <nav aria-label="All places">
        <ul>{PRIMARY.map(item)}</ul>
        <hr />
        <ul>{MORE.map(item)}</ul>
      </nav>
      {auth !== null && auth.user !== null && (
        <div className="side-user">
          <a href="#/account" className="side-user-link" title={collapsed ? auth.user.username : undefined} aria-label={`Account: ${auth.user.username}`}>
            <span className="avatar" aria-hidden="true">{initialOf(auth.user.username)}</span>
            <span className="side-text"><strong>{auth.user.username}</strong><small className="muted">Account</small></span>
          </a>
          <button type="button" className="side-signout" aria-label="Sign out" title="Sign out" onClick={signOut}><Icon name="logout" size={18} /></button>
        </div>
      )}
      <button type="button" className="side-toggle" aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={toggle}>
        <Icon name="more" />
        <span className="side-text">Collapse</span>
      </button>
    </aside>
  );
}
