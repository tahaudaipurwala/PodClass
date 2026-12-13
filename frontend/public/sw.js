/* PodClass service worker.
 *
 * What it does: keeps the app shell (the page, scripts, styles, icons) so the app opens offline.
 * What it never does: WRITE anything from /api/ (lessons, answers, notes, audio) into a cache.
 * Those are private and can change. The one thing it READS is audio the person explicitly chose
 * to keep on this device ("Save for offline"): the page puts those files into AUDIO_CACHE itself.
 *
 * The two placeholders below are filled in by scripts/buildServiceWorker.mjs after `vite build`.
 */
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE_PREFIX = "podclass-shell-";
const CACHE_NAME = CACHE_PREFIX + VERSION;
const AUDIO_CACHE = "podclass-offline-audio-v1"; // must match src/offline/offlineLibrary.ts
const AUDIO_PATH = /^api\/v1\/audio\/[0-9a-f]{64}\.wav$/;

/**
 * Decide how to answer a request. Pure, so the tests can call it.
 * @returns {"ignore" | "navigation" | "shell" | "saved-audio"}
 */
function decide(method, urlString, scopeString, mode, precacheUrls) {
  if (method !== "GET") return "ignore";
  const url = new URL(urlString);
  const scope = new URL(scopeString);
  if (url.origin !== scope.origin) return "ignore"; // other sites: not ours to keep
  if (!url.pathname.startsWith(scope.pathname)) return "ignore";
  const rest = url.pathname.slice(scope.pathname.length);
  if (AUDIO_PATH.test(rest)) return "saved-audio"; // only ever answered from files the person saved
  if (rest.startsWith("api/")) return "ignore"; // never keep private or changing data
  if (mode === "navigate") return "navigation";
  return precacheUrls.has(url.origin + url.pathname) ? "shell" : "ignore";
}

/**
 * Which bytes a "Range: bytes=a-b" header asks for, out of `length`.
 * @returns {{start: number, end: number} | "invalid" | null} null = no (usable) Range header
 */
function parseRange(header, length) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") {
    const n = Number(m[2]); // the last n bytes
    if (n === 0) return "invalid";
    start = Math.max(0, length - n);
    end = length - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? length - 1 : Math.min(Number(m[2]), length - 1);
  }
  if (start >= length || start > end) return "invalid";
  return { start, end };
}

/** Answers from a saved audio file, honouring Range (an <audio> element seeks with it). */
async function savedAudio(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(request.url, { ignoreVary: true, ignoreSearch: true });
  if (!hit) return fetch(request); // not saved: the normal network answer
  const body = await hit.arrayBuffer();
  const type = hit.headers.get("content-type") || "audio/wav";
  const range = parseRange(request.headers.get("range"), body.byteLength);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "content-range": "bytes */" + body.byteLength } });
  }
  const common = { "content-type": type, "accept-ranges": "bytes" };
  if (range === null) return new Response(body, { status: 200, headers: { ...common, "content-length": String(body.byteLength) } });
  const part = body.slice(range.start, range.end + 1);
  return new Response(part, {
    status: 206,
    headers: { ...common, "content-length": String(part.byteLength), "content-range": "bytes " + range.start + "-" + range.end + "/" + body.byteLength },
  });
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
    if (how === "saved-audio") {
      event.respondWith(savedAudio(request));
    } else if (how === "navigation") {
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

if (typeof module !== "undefined") module.exports = { decide, precacheUrlSet, parseRange, CACHE_PREFIX };
