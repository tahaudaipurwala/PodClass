# Phase 9, Task 6 — Acceptance runs in a real browser

## 1. Concept
Unit tests and a mock backend prove the code follows the API; they cannot prove the pieces work together. This task drives the real web app in real Chromium against the real C++ server with real Kokoro voices (the language model is a fake that returns a fixed outline and short lessons), and measures what the plan asks: the gap between parts, resuming, bookmarks and deletion.

## 2. Architecture
`vite` (dev, proxying `/api`) → real `podclass_server` (sherpa build, Kokoro) → fake OpenAI-compatible model on a local port. A Node script (`docs/longform-sample/browser_gap.js`, Playwright) is the listener.

## 3. Workflow
Plan a 9-minute session (3 parts of 5 short sections) → wait for part 1 → click Listen → listen to everything at 1× → record every `ended`/`playing`/`waiting`/`error` event of the `<audio>` element → play part 2 for 9 s, pause → reload → "Continue" → bookmark → delete the session in the library → count audio files.

## 4. Technology
Playwright (library, not test runner), Chromium with `--mute-audio`, `performance.now()` timestamps inside the page.

## 5. Files
`docs/longform-sample/browser_gap.js`; fake model `fake_llm.py` (earlier task); fixes in `frontend/src/session/useListeningProgress.ts` and `backend/src/api/listening_routes.cpp`.

## 6. Complete code
The script is about 90 lines. See the file.

## 7. Important code explained
The player's `<audio>` is never placed in the page, so event listeners are attached by wrapping `HTMLMediaElement.prototype.play` the first time an element plays. (My first version listened on `document` and recorded nothing: an unattached element has no ancestors.)

## 8. Run
Start the fake model, the server with `PODCLASS_LOCAL_LLM_URL`, `PODCLASS_TTS_MODEL_DIR`, `PODCLASS_DATA_DIR`, then `PODCLASS_BACKEND=http://127.0.0.1:8080 npx vite`, then `node browser_gap.js` from `frontend/` (needs `playwright`).

## 9. Expected output (measured, final run)
| Check | Result |
|---|---|
| First part playable | about 41 s after "Plan my session" (fake model, CPU-only voice) |
| Audio files played back to back | 15 (3 parts × 5 sections) |
| Gap between consecutive files, incl. the two part boundaries | 14 gaps, **median 22 ms, max 50 ms** (limit in the plan: 2 s) |
| "Waiting for the next part" | 0 times (part N+1 was written while part N played) |
| `<audio>` errors | 0; page errors/console errors: none |
| Pause at 0:08 in part 2, reload | page offered "Continue from part 2 (0:08)"; playback resumed at audio time 8.67 s |
| Bookmark | created (needed fix below), listed, library shows "1 bookmark" |
| Library row after resuming | "stopped at 0:08" (after fix) |
| Delete session from the library | page shows empty library; `audio/` folder: 0 files (the delete reply of the first run said 15 removed) |

## 10. Debug common problems (and the three bugs this run found)
1. **Stale test server.** The first run hung because my sherpa build predated the progress routes (`GET /progress` answered "no such endpoint"), so the server never learned the listener's part and never wrote part 3. Rebuild before a real run.
2. **Bookmark creation was rejected by the web app.** The server's `201` reply had no `created_at` (list entries do). The strict parser refused it, so no bookmark appeared. The server now returns it, with a unit test that the created reply has every field of a list entry.
3. **"Continue" overwrote the place with 0:00.** The progress hook saved as soon as the part changed, before the saved second was applied. It now saves only once the player is playing or paused; a unit test covers it.

## 11. Test
Backend: 524 unit tests (one extended). Web: 247 unit (1 new), 18 Chromium e2e. The real-browser script is the acceptance run itself.

## 12. Connection to next module
Task 7 writes `docs/PHASE_9_REVIEW.md` from these numbers.

## 13. GitHub workflow
One commit with the two fixes, the script and these notes.

## Honest limits
- The gap result is for **same-origin local playback in Chromium**, where the browser prefetches `preload="auto"` files from a local server in a few milliseconds. Over a slow network, or on a phone, it can be larger. Not tested on Firefox, Safari, iOS or Android.
- "No waiting" is because the fake model answers instantly and the voice (about 2× real time on this CPU) stays ahead of playback. A **real model** adds writing time per part; whether part N+1 is ready in time with Gemini was not tested (no key).
- English only; no Hindi session; nobody listened to the audio (it was muted); the voices and the sounds at part boundaries were not judged by a human.
- Windows runs, Gate G2 and CI for these commits are still unseen.
