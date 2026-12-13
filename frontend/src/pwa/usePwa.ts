import { useCallback, useEffect, useState } from "react";
import { registerServiceWorker, type UpdateHandle } from "./registerServiceWorker";

/** Chrome and Edge's "install" event; not in the standard type definitions. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface PwaState {
  online: boolean;
  /** True when a newer version of the app is ready to replace this one. */
  updateReady: boolean;
  applyUpdate(): void;
  /** True while the browser offers installing the app (and it is not installed yet). */
  canInstall: boolean;
  install(): void;
}

export function usePwa(): PwaState {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [update, setUpdate] = useState<UpdateHandle | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    const beforeInstall = (e: Event) => {
      e.preventDefault(); // keep the event so the button can use it
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const installed = () => setInstallEvent(null);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", installed);
    void registerServiceWorker({ onUpdateReady: (handle) => setUpdate(handle) });
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  const applyUpdate = useCallback(() => update?.apply(), [update]);
  const install = useCallback(() => {
    if (!installEvent) return;
    void installEvent.prompt().then(() => installEvent.userChoice).finally(() => setInstallEvent(null));
  }, [installEvent]);

  return { online, updateReady: update !== null, applyUpdate, canInstall: installEvent !== null, install };
}
