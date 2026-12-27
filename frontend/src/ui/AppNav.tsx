import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { motion } from "motion/react";
import { Icon, LogoMark } from "./Icon";
import { MORE, PRIMARY, type NavItem } from "./nav";
import { ThemeToggle } from "./ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { CommandPalette } from "./CommandPalette";
import { SECTIONS, scrollToSection, useScrollSpy } from "./Landing";
import { useMediaQuery } from "./useMediaQuery";
import { SIDEBAR_QUERY } from "./AppSidebar";

type Current = (key: string) => { "aria-current"?: "page" };

/**
 * The app's header and menu. On a computer it is a top bar; on a phone the same links become a bottom tab bar
 * (4 main places and "More"). "More" opens a panel with the other places and sign-out.
 */
export function AppNav({ current, moreIsCurrent, native, signedInAs, onSignOut, landing = false, onStart }: {
  landing?: boolean;
  onStart?: () => void;
  current: Current;
  moreIsCurrent: boolean;
  native: boolean;
  signedInAs: string | null;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const desktop = useMediaQuery("(min-width: 768px)");
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const spy = useScrollSpy(SECTIONS.map((x) => x.id), landing && wide);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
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
    <motion.a key={item.key} href={item.href} className={`nav-link ${extra}`.trim()} aria-label={item.label === item.short ? undefined : item.label} {...current(item.key)} onClick={() => setOpen(false)} whileTap={{ scale: 0.94 }} transition={{ type: "spring", stiffness: 500, damping: 28 }}>
      {current(item.key)["aria-current"] === "page" && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
      <Icon name={item.icon} />
      <span className="nav-text">{item.short}</span>
    </motion.a>
  );
  const server: NavItem = { key: "server", href: "#/server", label: "Server", short: "Server", icon: "server" };

  return (
    <header className="site-header">
      <a href="#" className="brand" aria-label="PodClass home">
        <LogoMark />
        <span className="brand-name">PodClass</span>
      </a>
      {landing && wide && (
        <nav aria-label="Sections" className="section-links">
          {SECTIONS.map((x) => <button key={x.id} type="button" className="nav-link" aria-current={spy === x.id ? "true" : undefined} onClick={() => scrollToSection(x.id)}>{x.label}</button>)}
        </nav>
      )}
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
      <button type="button" className="cmdk-trigger" aria-label="Search places (Ctrl+K)" onClick={() => setPalette(true)}>
        <span>Search</span> <kbd>Ctrl K</kbd>
      </button>
      {desktop && <ThemeToggle />}
      <AccountMenu />
      {landing && wide && onStart && <button type="button" className="primary shimmer header-cta" onClick={onStart}>Make a lesson</button>}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <div className="sheet-backdrop" hidden={!open} onClick={() => setOpen(false)} aria-hidden="true" />
      <div ref={panel} id="more-panel" className="more-panel" hidden={!open} role="group" aria-label="More places">
        <div className="sheet-handle" aria-hidden="true" onPointerDown={startDrag} />
        <div className="more-grid">{MORE.map((i) => link(i, "more-link"))}</div>
        <div className="more-foot">
          {!desktop && <ThemeToggle />}
          {signedInAs !== null && (
            <>
              <a className="link-button" href="#/account">Account</a>
              <button type="button" className="link-button" onClick={onSignOut}>
                Sign out ({signedInAs})
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
