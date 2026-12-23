import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type Kind = "ok" | "error" | "info";
interface ToastItem { id: number; kind: Kind; text: string; ms: number }
type Notify = (text: string, kind?: Kind) => void;

const ToastContext = createContext<Notify>(() => {});

/** Short messages that fade themselves away (4 s, with a countdown bar). Use instead of alert(). Without a provider, it does nothing. */
export function useToast(): Notify {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback<Notify>((text, kind = "ok") => {
    const id = next.current++;
    const ms = kind === "error" ? 7000 : 4000;
    setItems((list) => [...list.slice(-2), { id, kind, text, ms }]); // at most 3 at once
    timers.current.set(id, window.setTimeout(() => dismiss(id), ms));
  }, [dismiss]);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((h) => window.clearTimeout(h));
  }, []);

  const value = useMemo(() => notify, [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="region" aria-label="Notifications">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
            <Icon name={t.kind === "error" ? "claims" : "spark"} size={18} />
            <span>{t.text}</span>
            <button type="button" className="toast-close" aria-label="Dismiss message" onClick={() => dismiss(t.id)}>×</button>
            <i className="toast-bar" style={{ animationDuration: `${t.ms}ms` }} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
