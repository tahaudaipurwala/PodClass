# Phase 12, task 16: lessons and podcasts timing out at Google

1. **Goal.** Screenshots showed 'no response before the read timeout' for lessons and podcast scripts while short Agent replies worked.
2. **Cause or need.** A big response schema can make Gemini very slow (a hypothesis, not proven).
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** The first try (with schema) waits 50 s; a timeout is retried at once without the schema (JSON mode and our own validator remain) and the choice is remembered; thinking goes 'minimal', then 'low', then none as models reject each; total budget 200 s. Settings got three tests (quick, long, structured) so the slow kind is visible.
5. **Where.** The changelog entry T16 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests with a slow stand-in; Settings tests.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Whether schema size is really the cause with real Google.
12. **Honest limits.** Without the schema, output is validated by our code only.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
