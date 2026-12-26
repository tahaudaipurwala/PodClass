import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { motion } from "motion/react";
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

  // On a phone the panel is a bottom sheet: drag the handle down to close it.
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = panel.current;
    if (!el) return;
    const y0 = e.clientY;
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const move = (m: PointerEvent) => {
      el.style.transition = "none";
      el.style.transform = `translateY(${Math.max(0, m.clientY - y0)}px)`;
    };
    const up = (u: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      const dy = u.clientY - y0;
      el.style.transition = "";
      el.style.transform = "";
      if (dy > 80) setOpen(false);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const link = (item: NavItem, extra = "") => (
    <a key={item.key} href={item.href} className={`nav-link ${extra}`.trim()} aria-label={item.label === item.short ? undefined : item.label} {...current(item.key)} onClick={() => setOpen(false)}>
      {current(item.key)["aria-current"] === "page" && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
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
      <div className="sheet-backdrop" hidden={!open} onClick={() => setOpen(false)} aria-hidden="true" />
      <div ref={panel} id="more-panel" className="more-panel" hidden={!open} role="group" aria-label="More places">
        <div className="sheet-handle" aria-hidden="true" onPointerDown={startDrag} />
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
