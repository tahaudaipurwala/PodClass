# Phase 9 Review and Sign-off

- **Phase:** 9 — Long-Form Listening & Lesson Library (Modules H and I)
- **Review date:** 13 December 2026
- **Result:** ⚠️ **Built and tested; two of four acceptance items fully proven, two only partly.** Nobody has run a real 20-minute session end to end in a browser, and no real language model has written a part. Phase 10 may start.

## 1. What Phase 9 produced
| Task | Deliverable | Study notes |
| :--- | :--- | :--- |
| 1 | Safe deletion: shared audio files removed only when unused; delete lesson / podcast / session | [task-1](learning/phase-9-task-1.md) |
| 2 | Long-form planner: outline of 2–12 parts, validator, one repair attempt | [task-2](learning/phase-9-task-2.md) |
| 3 | Session service: parts written one ahead of the listener, retries with back-off, cancel / resume / recover | [task-3](learning/phase-9-task-3.md) |
| 4 | Listening progress, bookmarks, library search and "continue listening" (migration v7) | [task-4](learning/phase-9-task-4.md) |
| 5 | Web: session form and player, library page, bookmarks, resume | [task-5](learning/phase-9-task-5.md) |
| 6 | Real-browser acceptance run; two bugs found and fixed | [task-6](learning/phase-9-task-6.md) |

## 2. Test evidence
Backend 524 unit + 26 integration (ASan/UBSan; session tests also clean under TSan; listening tests 30× repeated). Frontend 247 unit, 18 Playwright tests (Chromium, mock backend, axe scans with zero violations, 360 px). Real runs: server + Kokoro voices + web app in Chromium (Task 6), and a 4-part 20-minute session generated on the real server (Task 3). **The language model in every run was a fake returning fixed text.**

## 3. Acceptance criteria
| Criterion | Result | Evidence and limit |
| :--- | :--- | :--- |
| A 20+ minute session plays without gaps longer than 2 s between chunks | ⚠️ **partly** | In real Chromium, 14 gaps between 15 files (including two part boundaries): median 22 ms, max 50 ms; the next part was always ready in time. But that session was about 4.5 minutes. The 20-minute session was generated on the real server (parts ready about 125 s apart, each plays about 312 s) but was not *played* end to end. Gaps with a real model's writing time, a slow network or a phone are untested. |
| Closing the tab mid-session and reopening resumes at the saved position | ✅ (sessions, Chromium) | Paused at 0:08 in part 2, reloaded, page offered "Continue from part 2 (0:08)"; playback resumed at 8.67 s. Single lessons and podcasts do not save progress from their own pages yet. |
| Bookmarks jump to the exact segment and offset | ⚠️ **partly** | Bookmarks store part, segment and offset and are listed and deleted in the real browser. The jump uses the same seek as "Continue" (proven at 8.67 s); clicking a bookmark itself was checked only in unit and mock-backend tests. |
| Deleting a lesson removes its segments, audio files, and bookmarks | ✅ | Backend tests for every item type (shared files kept while used, refused while generating); on the real server a deleted session left 0 audio files and no progress or bookmarks (database triggers, tested). |

## 4. Bugs the real runs found (and that tests alone had missed)
Stale test server (rig error, not product); the bookmark-create reply lacked `created_at` so the web app rejected it; "Continue" overwrote the saved place with 0:00; and, in the mock-backend browser tests, the fixed player bar covered the bookmark button and the header overflowed at 360 px.

## 5. Open items carried forward
1. **Real-LLM run** (your Gemini key): outline quality, part quality, writing time per part, rate-limit behaviour over a 20–60 minute session.
2. **A full 20-minute session played in a real browser**, then on a phone and in Firefox/Safari.
3. Progress and bookmarks for single lessons and podcasts (the API supports them; only the session page uses them).
4. Gaps depend on the next part being written in time. The server waits for the listener (one part ahead); if a model is slower than playback, the player says "waiting" rather than gapping silently. Not measured with a slow model.
5. No sync between devices or an offline cache (Phase 10 PWA); progress is saved on the server only.
6. Hindi sessions were never generated or played; no native-speaker check.
7. Deleting sessions is refused while writing; there is no bulk delete, no age-based cleanup, no authentication (keep on loopback until Phase 10).
8. Not tested: Windows build of this code, CI for commits since 12e3859 (repository moved to `tahaudaipurwala/PodClass`).
9. From earlier phases: live-LLM and native-speaker items, real OCR run, human listening, tags v0.2.0–v0.4.0, Gate G2.
