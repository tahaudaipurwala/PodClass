/**
 * Where the PodClass server is, for the Android/iOS app.
 *
 * In a browser the page and the API share one origin, so the address is empty. Inside the
 * Capacitor app the page is served from the phone itself (https://localhost), so the person must
 * say where THEIR server is. The address is only a web address: no password or key is ever kept
 * here (API keys stay in the server's environment).
 */
export const SERVER_ADDRESS_KEY = "podclass.server";

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

/** True inside a Capacitor app (the native shell injects `window.Capacitor`). */
export function isNativeApp(win: { Capacitor?: CapacitorGlobal } = window as unknown as { Capacitor?: CapacitorGlobal }): boolean {
  try {
    return win.Capacitor?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

export type AddressCheck = { ok: true; origin: string } | { ok: false; reason: string };

/**
 * "The developer's own computer": localhost and the 127.x loopback block. On an emulator or a phone on a
 * cable, `adb reverse tcp:8080 tcp:8080` makes the computer's server answer on the phone's own localhost,
 * so no other address is needed (and none is written into the app, which the bundle check forbids).
 * The Android release build refuses http anyway; only the debug build's network config allows it.
 */
const isDevelopmentHost = (host: string): boolean => host === "localhost" || host.startsWith("127.") || host === "[::1]";

export function normalizeServerAddress(input: string): AddressCheck {
  const text = input.trim();
  if (text === "") return { ok: false, reason: "Type the address of your PodClass server." };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, reason: "That is not a web address. Example: https://podclass.example.com" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "Use an address that starts with https://" };
  if (url.username !== "" || url.password !== "") return { ok: false, reason: "Do not put a user name or password in the address." };
  if (url.protocol === "http:" && !isDevelopmentHost(url.hostname)) {
    return { ok: false, reason: "Use https://. The app will not send your notes over plain http (only a test server on this computer may use http)." };
  }
  // Only the origin is kept: a path, query or fragment would break every API address built from it.
  return { ok: true, origin: url.origin };
}

export function getServerAddress(storage: Pick<Storage, "getItem"> = localStorage): string | null {
  try {
    const value = storage.getItem(SERVER_ADDRESS_KEY);
    if (value === null) return null;
    const check = normalizeServerAddress(value);
    return check.ok ? check.origin : null; // a damaged value is the same as none
  } catch {
    return null;
  }
}

export function setServerAddress(origin: string, storage: Pick<Storage, "setItem"> = localStorage): boolean {
  try {
    storage.setItem(SERVER_ADDRESS_KEY, origin);
    return true;
  } catch {
    return false;
  }
}

export type TestResult = { ok: true } | { ok: false; message: string };

/** Asks the server's health endpoint. A browser reports a missing CORS permission as a plain network error. */
export async function testServer(origin: string, fetchImpl: typeof fetch = (...a) => fetch(...a), timeoutMs = 6000): Promise<TestResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${origin}/api/v1/health`, { signal: abort.signal, cache: "no-store" });
    if (!response.ok) return { ok: false, message: `The server answered with an error (${response.status}). Is this the PodClass address?` };
    const body: unknown = await response.json().catch(() => null);
    const looksRight = typeof body === "object" && body !== null && "status" in body;
    return looksRight ? { ok: true } : { ok: false, message: "That address answered, but not like PodClass." };
  } catch {
    return {
      ok: false,
      message:
        "Could not reach the server. Check the address and that the server is running. If it is, the server must allow this app: set PODCLASS_CORS_ORIGINS=https://localhost on the server and restart it.",
    };
  } finally {
    clearTimeout(timer);
  }
}
