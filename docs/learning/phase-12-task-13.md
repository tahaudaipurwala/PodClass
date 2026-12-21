# Phase 12, task 13: slowness you can see

1. **Goal.** A stuck Google call looked like an endless spinner and nobody could tell which call was slow.
2. **Cause or need.** No total time limit and no visible call history.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** One 150 s total budget per language-model request across all models and retries; a daily-quota 429 fails at once with a clear message; output limit 16384 tokens; Settings shows Recent Google calls (`GET /api/v1/status/calls`); the lesson page shows 'writing' or 'voicing part N of M' with elapsed time; the `audio_note` field is no longer dropped by the front-end parser.
5. **Where.** The changelog entry T13 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the budget and the call log; vitest for the parser and the pages.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** What real Google calls actually look like in the table (still waiting for your report).
12. **Honest limits.** A budget only limits waiting; it cannot make Google faster.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
