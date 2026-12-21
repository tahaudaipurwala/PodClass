# Phase 12, task 20: per-user data separation

1. **Goal.** With sign-in on, every account could see every lesson.
2. **Cause or need.** Nothing recorded who made an item.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** An `ownership` table (schema 11) and a gateway hook (`api/ownership.cpp`) claim items on creation and answer 404 for other people's items on every route, filter lists, the library, review cards and the summary. Items from before accounts have no owner and stay visible to all signed-in people. With sign-in off nothing changes.
5. **Where.** The changelog entry T20 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests; a real server with two accounts.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Many accounts at once under load; audio files are addressed by content hash and are not individually protected.
12. **Honest limits.** Bookmarks and review-card grading rely on unguessable ids.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
