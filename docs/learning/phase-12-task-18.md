# Phase 12, task 18: parallel use of lesson, podcast and Agent

1. **Goal.** Running a lesson, a podcast and the Agent at once made Google calls stall.
2. **Cause or need.** Too many simultaneous calls on a free key (a hypothesis).
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Google calls take turns: long structured calls run at most 2 at a time and quick calls have their own lane of 3, so a chat answer never waits behind a lesson. Waiting for a turn is not counted as 'Google did not answer' (it shows as 'waiting for a free turn'). Tunable with `PODCLASS_LLM_LONG_CALLS` and `PODCLASS_LLM_QUICK_CALLS` (0 = no limit).
5. **Where.** The changelog entry T18 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests with a slow HTTP double; a 6-way parallel run against a stand-in that stalls when too many overlap.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** That this is what really stalls with real Google.
12. **Honest limits.** Turn-taking makes the third lesson wait; that is the price of not stalling.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
