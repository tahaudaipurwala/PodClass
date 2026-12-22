import { useEffect, useRef, useState } from "react";
import { Icon, LogoMark } from "./Icon";
import { MORE, PRIMARY, type NavItem } from "./nav";
import { ThemeToggle } from "./ThemeToggle";

type Current = (key: string) => { "aria-current"?: "page" };

/**
 * The app's header and menu. On a computer it is a top bar; on a phone the same links become a bottom tab bar
 * (4 main places and "More"). "More" opens a panel with the other places and sign-out.
 */
export function AppNav({ current, moreIsCurrent, native, signedInAs, onSignOut }: {
  current: Current;
  moreIsCurrent: boolean;
  native: boolean;
  signedInAs: string | null;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Close on Escape (focus returns to the button) and when a link in the panel is used.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const link = (item: NavItem, extra = "") => (
    <a key={item.key} href={item.href} className={`nav-link ${extra}`.trim()} aria-label={item.label === item.short ? undefined : item.label} {...current(item.key)} onClick={() => setOpen(false)}>
      <Icon name={item.icon} />
      <span className="nav-text">{item.short}</span>
    </a>
  );
  const server: NavItem = { key: "server", href: "#/server", label: "Server", short: "Server", icon: "server" };

  return (
    <header className="site-header">
      <a href="#" className="brand" aria-label="PodClass home">
        <LogoMark />
        <span className="brand-name">PodClass</span>
      </a>
      <nav aria-label="Main" className="main-nav">
        {PRIMARY.map((i) => link(i))}
        {native && link(server)}
        <button
          ref={button}
          type="button"
          className={`nav-link nav-more${moreIsCurrent ? " is-current" : ""}`}
          aria-expanded={open}
          aria-controls="more-panel"
          aria-label="More"
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="more" />
          <span className="nav-text">More</span>
        </button>
      </nav>
      <div ref={panel} id="more-panel" className="more-panel" hidden={!open} role="group" aria-label="More places">
        <div className="more-grid">{MORE.map((i) => link(i, "more-link"))}</div>
        <div className="more-foot">
          <ThemeToggle />
          {signedInAs !== null && (
            <button type="button" className="link-button" onClick={onSignOut}>
              Sign out ({signedInAs})
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
