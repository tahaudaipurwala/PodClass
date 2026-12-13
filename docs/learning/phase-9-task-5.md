# Phase 9, Task 5 — The web library and the long-session player

## 1. Concept
A long session is a list of parts that are written while you listen. The browser must (a) play the parts as one continuous listen, (b) remember where you stopped, (c) let you mark places, and (d) let you find and delete saved items. The server already does the hard parts (Tasks 1–4); this task is the web side.

## 2. Architecture
```
App (hash router) ─┬─ SessionStartPage  POST /sessions
                   ├─ SessionPage ── useSession (poll) ── GET /sessions/{id}, GET /lessons/{lesson_id}
                   │       │── usePlayer(PlayerController)  one <audio>, flattened playlist
                   │       └─ useListeningProgress ── PUT /progress/session/{id}
                   └─ LibraryPage ── GET /library, DELETE /lessons|podcasts|sessions/{id}
```
No new player was written. The existing `PlayerController` plays a list of `{index, url}`; a session is turned into one list.

## 3. Workflow
1. The form posts the notes; the page goes to `#/session/ses_…`.
2. `useSession` polls once a second while the session is `planning` or `running`, and loads each part's lesson once when the part is `ready` (a ready lesson never changes).
3. `flattenSegments` gives every segment the index `part × 1000 + segment`, so the controller sees one ordered list.
4. When the listener reaches the end of the loaded list and the session is still active, the controller says "Waiting for the next part…" and continues as soon as it arrives.
5. `useListeningProgress` saves the place when the part changes, on pause, every 5 s while playing, at the end, and on `pagehide`. For a session this save is also what tells the server to write the part after next.
6. On a fresh visit the saved place is offered as "Continue from part N (m:ss)".

## 4. Technology
React 19 + TypeScript strict, Vitest + Testing Library, Playwright (Chromium) against `e2e/mock-backend.mjs`. No new dependency.

## 5. Files
`api/types.ts`, `api/client.ts` (13 calls, 5 strict parsers), `router.ts`, `session/useSession.ts`, `session/useListeningProgress.ts`, `pages/SessionPages.tsx` (start form + player page), `pages/LibraryPage.tsx`, `player/PlayerBar.tsx` (`describe`, `onResume`), `App.tsx` (two nav links), `styles.css`; tests `session/session.test.tsx`, `pages/SessionPages.test.tsx`, `e2e/session.spec.ts`, and session/library endpoints in `e2e/mock-backend.mjs`.

## 6. Complete code
See the files above (about 900 lines of source, 450 of tests).

## 7. Important code explained
- **Composite index.** `playlistIndex(part, segment) = part*1000 + segment`; lessons have at most 40 segments, so it never collides, and `splitIndex` reverses it. The player stays ignorant of sessions.
- **Strict parsers.** `parseSession`, `parseBookmark`, `parseLibraryItem`, `parseProgress` check every field (ids by regex, ints ≥ 0, enums); the server's text is data. Ids are validated again before they go into a URL.
- **`isSettled(session)`** (completed, failed or cancelled) is the `complete` flag of the player: a failed session ends in "Finished" instead of waiting forever.
- **Retrying a lesson fetch.** If loading a ready part's lesson fails, the hook schedules another look; a test covers it.
- **Save de-duplication.** The progress hook skips a save whose (part, segment, whole second, completed) equals the last one, and forgets it when a save fails so the next try goes out.
- **Delete asks first**, shows "still being made or used" for a 409, and treats a 404 as already deleted.
- **Two layout bugs found by the browser test**, not by unit tests: the fixed player bar covered the bookmark button (added bottom padding like the lesson page), and the four-link header overflowed at 360 px (nav now wraps).

## 8. Run
```
cd frontend && npm test && npm run build && npx playwright test
```
With the real server: start it with an LLM and a voice, run `npm run dev`, open `#/session`.

## 9. Expected output
Unit: 246 tests pass (new: 23). E2E: 18 pass in Chromium (new: 2) — plan, listen, move to part 2 (part 3 appears only then), bookmark, reload and continue, library search, delete, axe with zero violations on the session and library pages, no horizontal scroll at 360 px.

## 10. Debug common problems
- "Waiting for the next part" forever: the server only writes one part ahead; check `PUT /progress/session/{id}` is answered 200.
- Continue button missing: progress exists only after the first play; a finished item (`completed`) does not offer it.
- Library lacks a lesson: lessons that are session parts are hidden; open the session.

## 11. Test
`src/session/session.test.tsx`, `src/pages/SessionPages.test.tsx`, `e2e/session.spec.ts`.

## 12. Connection to next module
Task 6 runs the acceptance checks against the real server and a real browser and measures the gap between parts.

## 13. GitHub workflow
Commit "Phase 9 task 5: web library and long-session player" on `main` with the test results in the body.

## Honest limits
- **Not gapless yet.** One `<audio>` element plays one file at a time, so there is a short silence while the next file loads. It has NOT been measured; Task 6 measures it in a real browser and decides whether a second element is needed. The plan's "no gap above 2 s" is not ticked.
- E2E ran only in Chromium against the **mock** backend (same API shape, 3 short tones). Not tried against the real C++ server in a browser, on Firefox/Safari, on a phone, or with real session timings.
- A bookmark can only be opened while its part is loaded; there is no rename or edit.
- Podcasts and single lessons do not yet write progress from their own pages (the library shows progress only for sessions so far).
- No live LLM was used.
