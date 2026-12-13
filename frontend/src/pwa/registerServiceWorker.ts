/** Where the service worker file is, relative to the page (works under a sub-path too). */
export const SERVICE_WORKER_URL = "sw.js";

export interface UpdateHandle {
  /** Ask the waiting worker to take over, then reload once it has. */
  apply(): void;
}

export interface RegisterOptions {
  /** A newer version has been downloaded and is waiting for the person to accept it. */
  onUpdateReady(handle: UpdateHandle): void;
}

/** Service workers need a secure page: https, or localhost for development. */
export function canUseServiceWorker(win: Pick<Window, "isSecureContext"> & { navigator: Navigator }): boolean {
  return win.isSecureContext && "serviceWorker" in win.navigator;
}

function handleFor(registration: ServiceWorkerRegistration, container: ServiceWorkerContainer, reload: () => void): UpdateHandle {
  return {
    apply() {
      const waiting = registration.waiting;
      if (!waiting) return;
      let reloaded = false;
      container.addEventListener("controllerchange", () => {
        if (reloaded) return; // once only, even if the event fires again
        reloaded = true;
        reload();
      });
      waiting.postMessage({ type: "SKIP_WAITING" });
    },
  };
}

/**
 * Registers the worker and reports updates. Returns false when it is not used (unsupported,
 * insecure page, or a development build, where a cached shell would hide code changes).
 */
export async function registerServiceWorker(
  options: RegisterOptions,
  win: Window & typeof globalThis = window,
  production: boolean = import.meta.env.PROD,
): Promise<boolean> {
  // Inside the mobile app the files are on the phone already, and a worker would only add a second cache to get wrong.
  const native = (win as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
  if (!production || native || !canUseServiceWorker(win)) return false;
  const container = win.navigator.serviceWorker;
  let registration: ServiceWorkerRegistration;
  try {
    registration = await container.register(SERVICE_WORKER_URL);
  } catch {
    return false; // the app works the same without it
  }
  const handle = handleFor(registration, container, () => win.location.reload());
  // A waiting worker only means "update" when an older version is running the page now.
  const announce = () => {
    if (registration.waiting && container.controller) options.onUpdateReady(handle);
  };
  announce();
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") announce();
    });
  });
  return true;
}
