# Phase 10, Task 1 — PWA manifest and service worker

## 1. Concept
A Progressive Web App is a website the browser can install like an app and open without a network. Two files make that so: a **manifest** (name, icons, colours, how to open) and a **service worker** (a script that sits between the page and the network and may answer from a saved copy). This task makes the *app shell* work offline. Lessons and audio are not saved yet (next task).

## 2. Architecture
```
index.html ─ manifest.webmanifest ─ icons/*.png
   │
   └ usePwa() ── registerServiceWorker("sw.js") ─► sw.js (public/, filled in after the build)
        │                                              install: save the shell (27 files)
        │                                              fetch:   navigation → network, else saved page
        │                                                       built file → saved copy
        │                                                       /api/*, other sites, writes → untouched
        └ PwaBar: "You are offline" · "Reload to update" · "Install PodClass"
```

## 3. Workflow
1. `vite build` writes `dist/`; `scripts/buildServiceWorker.mjs` lists its files and puts a version (hash of the files and of the worker's own code) into `dist/sw.js`.
2. First visit: the worker installs and saves the shell, then takes control.
3. Later visits online: the page always comes from the network (newest), built files from the saved copy (their names contain hashes, so a copy is always right).
4. Offline: the page itself comes from the saved copy; every route is a `#hash` of the same page, so the whole app opens. Calls to `/api` fail normally and the pages show their usual "cannot reach the server" messages, plus an "offline" notice.
5. New deploy: the browser sees a changed `sw.js`, downloads the new shell in the background and waits. `PwaBar` offers "Reload to update"; on click the new worker takes over and the page reloads once. The old cache is deleted when the new one activates. A reload is never forced in the middle of a lesson.

## 4. Technology
Plain service worker (no Workbox: the rules are 60 lines and a library would add a dependency to audit), Web App Manifest, Cache API, `beforeinstallprompt` for the install button, Pillow once to draw the original icon (five white sound bars on blue).

## 5. Files
`public/manifest.webmanifest`, `public/icons/*` (192, 512, maskable 512, apple-touch 180), `public/sw.js`, `scripts/buildServiceWorker.mjs`, `src/pwa/{registerServiceWorker.ts,usePwa.ts,PwaBar.tsx}`, `index.html`, `App.tsx`, `package.json` (build step), tests `scripts/serviceWorker.test.ts`, `src/pwa/pwa.test.tsx`, `e2e/pwa.spec.ts`.

## 6. Complete code
See the files; about 330 lines of source and 280 of tests.

## 7. Important code explained
- **`decide()`** is a pure function: "ignore" for anything not a GET, not our origin, outside our scope, or under `api/`. This is the security rule: **private lessons, answers and notes are never written to the cache**, and a test asserts it for several `/api` URLs and for the cache contents in a real browser.
- **Updates wait for the person** (`SKIP_WAITING` only on click). A first install is not called an update (`registration.waiting && navigator.serviceWorker.controller`).
- **Reload once** guard on `controllerchange`.
- **Only in production builds** (`import.meta.env.PROD`): a cached shell would hide code changes in development.
- **Old font files left out** of the saved list: browsers that can run workers all read woff2 (67 files → 27).
- **A real bug the browser found:** the offline page loaded but stayed empty. Saved files were not matched because the server answers with `Vary: Origin` and module scripts are requested with an `Origin` header. `cache.match(..., { ignoreVary: true })` fixes it; unit tests with fakes could never have shown it.

## 8. Run
```
cd frontend && npm run build && npx vite preview
```
Open `http://localhost:4173` (localhost counts as secure; elsewhere HTTPS is required). DevTools → Application → Service Workers; tick "Offline" and reload.

## 9. Expected output
Unit 263 pass (16 new). Playwright 21 pass (3 new): manifest and icons valid; Chromium's own installability check reports no errors; the app opens offline, shows the offline notice, `/api` is absent from every cache. A scripted "deploy" check (not committed) showed: banner appears after the files change, click reloads once, the old cache is gone.

## 10. Debug common problems
- Old version keeps showing: DevTools → Application → "Update on reload", or Unregister. In production the update banner appears after the next visit.
- No install button: Chrome/Edge only offer it once criteria are met and not yet installed; Safari uses Share → Add to Home Screen (no event).
- Offline page blank: check the Vary issue above and that `sw.js` was built (`__VERSION__` must not appear in `dist/sw.js`).

## 11. Test
`npx vitest run scripts src/pwa` and `npx playwright test e2e/pwa.spec.ts`.

## 12. Connection to next module
Task 2 saves lesson audio and text for offline playback: that needs its own, explicit, user-chosen cache (with range requests for seeking) and a "make available offline" button, not the shell worker.

## 13. GitHub workflow
Commit "Phase 10 task 1: PWA manifest and service worker" on `main`.

## Honest limits
- Tested in **Chromium only**, desktop, localhost. Not on Android Chrome, Safari/iOS (which handles install and storage differently), Firefox (no install prompt on desktop), or over real HTTPS.
- The install **prompt** itself was not exercised (the event cannot be triggered in automation); the code is unit-tested with a fake event and Chromium reports the app installable.
- Lessons, answers and audio do **not** work offline yet.
- Icons are my own simple design, unreviewed by a designer; the maskable icon's safe zone was set by calculation and not checked on a device.
- Update flow was verified with a scripted file change in Chromium, not with a real deploy.
