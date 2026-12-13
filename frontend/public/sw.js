/* PodClass service worker.
 *
 * What it does: keeps the app shell (the page, scripts, styles, icons) so the app opens offline.
 * What it never does: store anything from /api/ (lessons, answers, notes, audio). Those are
 * private, can change, and are the server's job; caching them is a separate, explicit feature.
 *
 * The two placeholders below are filled in by scripts/buildServiceWorker.mjs after `vite build`.
 */
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE_PREFIX = "podclass-shell-";
const CACHE_NAME = CACHE_PREFIX + VERSION;

/**
 * Decide how to answer a request. Pure, so the tests can call it.
 * @returns {"ignore" | "navigation" | "shell"}
 */
function decide(method, urlString, scopeString, mode, precacheUrls) {
  if (method !== "GET") return "ignore";
  const url = new URL(urlString);
  const scope = new URL(scopeString);
  if (url.origin !== scope.origin) return "ignore"; // other sites: not ours to keep
  if (!url.pathname.startsWith(scope.pathname)) return "ignore";
  const rest = url.pathname.slice(scope.pathname.length);
  if (rest.startsWith("api/")) return "ignore"; // never keep private or changing data
  if (mode === "navigate") return "navigation";
  return precacheUrls.has(url.origin + url.pathname) ? "shell" : "ignore";
}

function precacheUrlSet(scopeString) {
  const scope = new URL(scopeString);
  return new Set(PRECACHE.map((path) => new URL(path, scope).href));
}

if (typeof self !== "undefined" && typeof self.addEventListener === "function" && typeof module === "undefined") {
  const scopeUrl = () => self.registration.scope;

  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.addAll(PRECACHE.map((path) => new Request(new URL(path, scopeUrl()), { cache: "reload" }))))
        // A first install takes over at once. An update waits until the person agrees (SKIP_WAITING),
        // so a lesson is never interrupted by a surprise reload.
    );
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME).map((n) => caches.delete(n))))
        .then(() => self.clients.claim()),
    );
  });

  self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  });

  self.addEventListener("fetch", (event) => {
    const request = event.request;
    const precached = precacheUrlSet(scopeUrl());
    const how = decide(request.method, request.url, scopeUrl(), request.mode, precached);
    if (how === "navigation") {
      // Online: always the newest page. Offline: the saved page (every route is a #hash of it).
      event.respondWith(
        fetch(request).catch(() => caches.open(CACHE_NAME).then((c) => c.match(new URL("index.html", scopeUrl()).href, { ignoreVary: true }))),
      );
    } else if (how === "shell") {
      // Built files have content hashes in their names, so a saved copy is always the right one.
      event.respondWith(
        // ignoreVary: servers often send "Vary: Origin"; the module scripts then never match a copy saved
        // by the install step (found by the offline browser test).
        caches.open(CACHE_NAME).then((cache) => cache.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request))),
      );
    }
  });
}

if (typeof module !== "undefined") module.exports = { decide, precacheUrlSet, CACHE_PREFIX };
