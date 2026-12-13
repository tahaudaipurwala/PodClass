# Phase 9, Task 4 — Listening progress, bookmarks and the library

## 1. Concept
A library is only useful if you can find things, pick up where you stopped, and mark moments. Three small features share one idea: an **item** (a lesson, a podcast or a session) and a **position** inside it (part, segment, offset in milliseconds).

## 2. Architecture
`IListeningRepository` (implemented by the existing SQLite repository, migration v7) holds three things: `listening_progress` (one row per item), `bookmarks` (many per item) and one query, `list_library`, that merges lessons, podcasts and sessions with their progress and bookmark counts. `listening_routes` validates positions against the real item before saving.

## 3. Workflow
The player sends `PUT /progress/{kind}/{id}` as it plays; the library page calls `GET /library` (`filter=in_progress` is "continue listening"); a bookmark is `POST /bookmarks` with the current position. Progress for a session also moves the writing gate from Task 3.

## 4. Technology
SQLite: `UNION ALL` in a CTE, `LEFT JOIN`, `INSERT ... ON CONFLICT DO UPDATE`, `LIKE ... ESCAPE`, and three `AFTER DELETE` triggers.

## 5. Files
`storage/listening_repository.hpp`, additions in `storage/sqlite_lesson_repository.*`, `api/listening_routes.*`, `tests/unit/listening_test.cpp`.

## 6. Complete code
About 650 lines plus 290 of tests.

## 7. Important code explained
- **Positions are checked, not trusted.** `item_shape` returns how many segments each part has; a position past the end is a `400`, an unknown item a `404`, an id of the wrong kind a `404`.
- **Search is a title substring with `%`, `_` and `\` escaped**, bound as a parameter, so a search for `100%` finds "100%" and `x' OR '1'='1` is just text.
- **Triggers do the cleanup.** Progress and bookmarks belong to one of three tables, so a plain foreign key cannot cascade; a trigger on each table removes them in the same transaction as the delete.
- **Part lessons are hidden** from the library because the session is the thing you listen to.
- Bookmarks are ordered by insertion (rowid), because timestamps have one-second resolution and ties would otherwise be random (a flaky test found this).

## 8. Run
```
curl ':8080/api/v1/library?q=battery&kind=lesson'
curl -X PUT :8080/api/v1/progress/lesson/lsn_... -d '{"segment":2,"offset_ms":4000}'
curl -X POST :8080/api/v1/bookmarks -d '{"kind":"lesson","id":"lsn_...","segment":1,"note":"revisit"}'
```

## 9. Expected output
`{"items":[{"kind":"lesson","id":"lsn_...","title":"How batteries work","duration_ms":2000,"progress":{"segment":1,...}}]}`.

## 10. Debug common problems
- `400 ... segment N does not exist` -> the lesson is still being voiced, or you sent an index past the end.
- A finished lesson missing from the library -> it is a part of a session; look under the session.
- Old database -> the server migrates v6 to v7 on start (checked on a copy of a v6 database).

## 11. Test
11 new tests: progress save/overwrite and kinds not mixing, shapes, bookmark order and 200 cap, listing without part lessons, search (case, wildcards, injection text), in-progress filter, paging and counts, cleanup on delete, and every route's validation. 523 unit + 26 integration pass; the listening tests ran 30 times in a row without a failure.

## 12. Connection to next module
Task 5 builds the web library page, "continue listening", bookmarks and a player that plays a session's parts back to back, using these endpoints.

## 13. GitHub workflow
Commit "Phase 9 Task 4: listening progress, bookmarks, library search" to `main`.

## Honest limits
- Search covers titles only, not the text of lessons or notes.
- Positions are saved when the client sends them; the server does not know what is actually playing.
- There is no user account: progress and bookmarks belong to the whole install (single-user until Phase 10 adds auth).
- `GET /lessons` (the older list) still shows session part lessons; only `/library` hides them.
- The one-second timestamp resolution means "newest first" among items created in the same second is not guaranteed.
