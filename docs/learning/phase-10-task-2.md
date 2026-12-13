# Phase 10, Task 2 — Offline playback of lessons you choose to keep

## 1. Concept
Task 1 made the *app* open offline. This task lets a person keep a *lesson* on the device so it can be heard with no server. It is an explicit choice ("Save for offline"), because a saved lesson contains text derived from the person's notes and tens of megabytes of audio, and PodClass otherwise stores neither in the browser.

## 2. Architecture
```
LessonPage ── OfflineButton ── OfflineLibrary.save()
                                  ├─ fetch each /api/v1/audio/<hash>.wav (whole file, status 200, audio/*) → AUDIO_CACHE
                                  └─ lesson JSON + list of its audio → LESSON_CACHE  (/offline/lessons/<id>)
useLesson(api, id, …, savedCopy)  server unreachable (code "network") → saved copy, validated by parseLesson
sw.js  GET /api/v1/audio/<64 hex>.wav → answer from AUDIO_CACHE if present (with Range), else network
LibraryPage ── SavedOnDevice   list / open / remove
```

## 3. Workflow
1. Finished lesson → "Save for offline". The page fetches the exact lesson record, downloads every audio file once (shared files are not fetched twice), shows "n of N audio files", then writes the text last. Any failure removes the files this call added: never a half-saved lesson.
2. Offline: opening `#/lesson/<id>` fails to reach the server; `useLesson` falls back to the saved copy ("You are listening to the copy saved on this device"). The player asks for `/api/v1/audio/…`; the service worker answers from the audio cache, including `Range` requests so seeking works.
3. "Remove from this device" deletes the text and any audio no other saved lesson still needs.
4. A server answer of 404 (lesson deleted on purpose) is *not* replaced by the saved copy.

## 4. Technology
Cache API (not IndexedDB: the service worker must serve the audio and can only read caches), service-worker `Range` handling (`parseRange`, 206/416), existing strict `parseLesson`.

## 5. Files
`src/offline/offlineLibrary.ts`, `src/offline/OfflineControls.tsx`, `src/lesson/useLesson.ts` (saved copy), `src/pages/LessonPage.tsx`, `src/pages/LibraryPage.tsx`, `src/App.tsx`, `public/sw.js`; tests `src/offline/offline.test.tsx`, `scripts/serviceWorker.test.ts`, `e2e/pwa.spec.ts`.

## 6. Complete code
About 380 lines of source, 330 of tests.

## 7. Important code explained
- **The privacy rule changed in one place only.** The worker still never *writes* API data. It *reads* one thing: audio whose address is exactly `api/v1/audio/<64 hex>.wav` and which the page itself put into `podclass-offline-audio-v1`. A test lists the URLs that must stay ignored (lessons, tutor, events, POST, malformed or path-tricked audio addresses).
- **Whole files only.** The download refuses status 206 and non-`audio/` content types, so a truncated or error page can never be saved as sound.
- **Rollback.** Files added by a failed save are deleted; files that already existed are left alone.
- **Reference counting on remove.** Audio is content-addressed and shared, so remove keeps any file another saved lesson lists.
- **Quota.** A `QuotaExceededError` becomes "There is not enough space on this device."
- **Range answers** are built from the saved bytes (206 + `Content-Range`, 416 when outside the file, whole file when there is no usable header).

## 8. Run
```
cd frontend && npm run build && npx vite preview
```
Make a lesson, press "Save for offline", then DevTools → Network → Offline, reload the lesson, press Listen.

## 9. Expected output
Unit 279 pass (16 new); Playwright 22 pass (1 new): lesson saved, offline reload shows the saved copy, `Range: bytes=10-19` returns 206 with `bytes 10-19/<total>`, the player advances from part 1 to part 2 offline (real audio decoded from the cache), the library lists it, remove empties the cache.

## 10. Debug common problems
- No button: the lesson is not finished, or the page is not a secure context (the Cache API is missing).
- Offline but nothing plays: the service worker was not yet in control (reload once after the first visit); in development builds there is no worker.
- Lesson deleted on the server still plays: only when the server cannot be reached; once it answers 404 the page says so, and the saved copy can be removed from the library.
- Storage "evicted": browsers may clear site data under pressure; `navigator.storage.persist()` is not requested yet.

## 11. Test
`npx vitest run src/offline scripts` and `npx playwright test e2e/pwa.spec.ts`.

## 12. Connection to next module
Task 3 wraps this same web app in Capacitor for Android; inside the app shell the WebView has the same Cache API and service worker rules, to be verified on a device.

## 13. GitHub workflow
Commit "Phase 10 task 2: save lessons for offline playback".

## Honest limits
- **Single lessons only.** Long sessions and podcasts cannot be saved yet.
- **Offline, only listening works.** Asking questions, bookmarks, progress and the library of server items need the server (the app says so; the notice bar is shown).
- Progress made while offline is not saved to the server (the local "continue" position still is).
- Tested in desktop Chromium with a mock backend only; storage limits, eviction, Safari/iOS (7-day script storage rules) and Android were not tested.
- Saved text is not encrypted: anyone with access to the browser profile can read it. The button's help text and the removal button are the control; a "remove all" and storage-used display are not built.
