import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { MORE, PRIMARY, type NavItem } from "./nav";

interface Entry { id: string; label: string; hint: string; item: NavItem }

const ALL: Entry[] = [...PRIMARY, ...MORE].map((item) => ({ id: item.key, label: item.label, hint: item.key, item }));

/** Does every word of the query appear in the label or key? Small and predictable beats clever here. */
export function matches(query: string, e: Pick<Entry, "label" | "hint">): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${e.label} ${e.hint}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

/** Ctrl/Cmd+K: jump to any place by typing. Arrow keys move, Enter goes, Escape closes and returns focus. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const list = useMemo(() => ALL.filter((e) => matches(q, e)), [q]);

  useEffect(() => { if (open) { setQ(""); setActive(0); window.setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => { setActive(0); }, [q]);
  // Escape closes wherever focus is (after a page change the app may move focus to the new heading)
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, onClose]);

  const go = (e: Entry | undefined) => {
    if (!e) return;
    window.location.hash = e.item.href.replace(/^#/, "") === "" ? "" : e.item.href;
    onClose();
  };
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); setActive((a) => Math.min(a + 1, Math.max(0, list.length - 1))); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (ev.key === "Enter") { ev.preventDefault(); go(list[active]); }
    else if (ev.key === "Tab") { ev.preventDefault(); input.current?.focus(); } // the dialog holds only the input and the list
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="cmdk-overlay" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduce ? {} : { opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            className="cmdk" role="dialog" aria-modal="true" aria-label="Go to" onKeyDown={onKey} onMouseDown={(e) => e.stopPropagation()}
            initial={reduce ? false : { opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? {} : { opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            <input
              ref={input} className="cmdk-input" type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list"
              aria-activedescendant={list[active] ? `cmdk-${list[active]!.id}` : undefined} placeholder="Go to… (lesson, podcast, live, settings)" aria-label="Search places"
              value={q} onChange={(e) => setQ(e.target.value)}
            />
            <ul id="cmdk-list" role="listbox" className="cmdk-list" aria-label="Places">
              {list.map((e, i) => (
                <li key={e.id} id={`cmdk-${e.id}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseMove={() => setActive(i)} onClick={() => go(e)}>
                  <Icon name={e.item.icon} size={18} /> <span>{e.label}</span>
                </li>
              ))}
              {list.length === 0 && <li className="cmdk-empty" role="presentation">Nothing called "{q}". Try "lesson" or "settings".</li>}
            </ul>
            <p className="cmdk-foot muted" aria-hidden="true"><kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> go · <kbd>Esc</kbd> close</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
