# Phase 12, task 21: usage meter

1. **Goal.** You could not see how many Google requests were used today.
2. **Cause or need.** No counter existed.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Settings -> 'Google requests used today' lists per model the successful calls today and what is left once Google names a limit in its own 429 message. Saved in `usage_today.json`. The day is cut at midnight Pacific using fixed UTC-8.
5. **Where.** The changelog entry T21 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests; the stand-in server.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real Google counts.
12. **Honest limits.** The day boundary is an hour off in summer; limits are shown only when Google stated them.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
