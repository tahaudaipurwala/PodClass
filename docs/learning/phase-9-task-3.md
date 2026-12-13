# Phase 9, Task 3 — The long-form session service (write part n+1 while part n plays)

## 1. Concept
A 20-minute session is four lessons. Writing and voicing them all up front makes the student wait and wastes model calls if they stop listening. So the server stays a little ahead of the listener: it writes part 0, then part 1, and only writes part 2 when the listener reaches part 1. The listener's position is the gate.

## 2. Architecture
`SessionService` runs one driver job per session on its own pool. The driver: read notes -> `LongFormPlanner` outline -> save parts -> for each part wait until `part <= playing_part + lookahead` -> ask the existing `LessonService` for a lesson with a **part brief** -> poll that lesson until it completes -> mark the part ready. Sessions and parts live in SQLite (migration v6: `sessions`, `session_parts`); each part points to its lesson.

## 3. Workflow
`POST /sessions` -> planning -> running -> (parts become ready one by one) -> completed. `PUT /sessions/{id}/position` opens the gate. Failures: a hard error ends the session as `failed` with a message naming the part; `resume` writes only the missing parts. A rate-limited or timed-out part is retried (3 tries, waits 5 s then 10 s) and the failed attempt's lesson is deleted so it never shows in the library.

## 4. Technology
`std::jthread` pool with stop tokens, `std::condition_variable_any` (waits wake on a stop request), SQLite foreign keys, the existing lesson pipeline.

## 5. Files
`storage/session_repository.hpp` + additions in `sqlite_lesson_repository.*` (migration v6), `services/session_service.*`, `api/session_routes.*`, `services/lesson_prompt.*` and `explanation_engine.cpp` (part brief), `services/library_service.*` (delete session; refuse deleting a part lesson alone), `tests/unit/session_test.cpp`, `docs/longform-sample/*`.

## 6. Complete code
See the files above (about 900 lines plus 480 of tests).

## 7. Important code explained
- **Part brief as data.** It says "part 2 of 4, cover X, earlier parts A, later parts C". It goes after the notes inside `<part_brief>` tags (tag text neutralised, like `<source_material>`); the system prompt gets one extra rule saying the brief is an assignment, not instructions. The brief comes from the model's own outline of untrusted notes, so it is treated like the notes.
- **Gate.** `lookahead = 1` means "the listener's part plus one". The driver sleeps on a condition variable that `set_playing_part` and cancellation both wake.
- **Order of cleanup on failure.** The failed part keeps its lesson link, so deleting the session removes that lesson and its audio.
- **Restart.** Sessions that were running become `failed: interrupted`; their finished parts stay and `resume` continues.

## 8. Run
```
curl -X POST :8080/api/v1/sessions -d '{"notes":"...","minutes":20}'
curl :8080/api/v1/sessions/ses_...
curl -X PUT :8080/api/v1/sessions/ses_.../position -d '{"part":1}'
```

## 9. Expected output
Real server, real Kokoro, fake model: 4 parts, 20.9 min of audio for 20 planned; part 0 ready at 124 s, part 1 at 245 s, parts 2-3 stayed pending until the position moved, then each took about 127 s (voice 2.5x faster than playback). Deleting the session removed all 40 audio files (58 MB). Details in `docs/longform-sample/README.md`.

## 10. Debug common problems
- Session stuck `running` with `pending` parts -> the gate is closed: send the position.
- `409` deleting a lesson -> it is a session part; delete the session.
- `failed: interrupted` after a restart -> `POST .../resume`.

## 11. Test
14 session tests (repository, brief, prompt, gate, cancel while planning and while waiting, bad outline, hard failure + resume, rate-limit retry, bad input, routes, delete with lessons) and 2 more library checks; 512 unit + 26 integration pass under ASan/UBSan; session tests ran clean 4x under ThreadSanitizer (a first TSan run found a data race in my test double, fixed).

## 12. Connection to next module
Task 4 adds saved listening progress (part and segment offset), bookmarks, and the library listing/search that hides part lessons inside their session. Task 5 plays parts back to back without a gap.

## 13. GitHub workflow
Commit "Phase 9 Task 3: long-form session service" to `main`.

## Honest limits
- Only a fake model wrote the outline and lessons; real-model writing time and quality are unmeasured.
- The first sound waits for a whole part (about 2 minutes here). Segments stream inside a lesson, so the web player should start earlier (Task 5).
- Playback was not simulated in real time; "ready before needed" is inferred from 127 s writing vs 312 s of audio.
- A lesson holds at most 12 segments (about 8 minutes of speech), so parts planned at 9-10 minutes may come out shorter than planned.
- Orphaned audio from a hard-failed or retried attempt may stay on disk until its lesson is deleted.
- Hindi sessions untested end to end.
