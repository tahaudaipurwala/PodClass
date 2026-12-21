# Phase 12, task 12: speed, voices, repair

1. **Goal.** Lessons and podcasts were slow, a lesson without sound did not say why, podcast scripts with bad titles were rejected, and voices were few.
2. **Cause or need.** Long waits, serial voice rendering and strict parsing.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Low 'thinking' effort (dropped automatically if a model rejects it) and a 75 s wait limit; cloud voices render several parts at once (`parallelism()`); `audio_note` explains silence; empty, missing or long podcast titles are repaired; every language gets eight Google voices (368 in total). Cloud voice requests are capped at 3 at once, a 429 drops that to 1 and every worker waits a shared, growing pause.
5. **Where.** The changelog entry T12 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for repair and the 429 pause; stand-in Google servers.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real speed and quota behaviour with a real key.
12. **Honest limits.** Parallel requests can hit free-tier rate limits.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
