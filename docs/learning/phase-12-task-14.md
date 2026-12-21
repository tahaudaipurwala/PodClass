# Phase 12, task 14: no extra clicks, fewer failures

1. **Goal.** A podcast needed a second click to voice itself, and long answers were cut off at the token limit.
2. **Cause or need.** Two separate steps and a fixed output size.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** A podcast voices itself as soon as its script is ready; a cut-off answer is asked again with twice the room (up to 32768 tokens); agent, tutor and planner limits were raised; a Hindi lesson needs 30% Devanagari instead of 50% so technical lessons pass; cloud voice requests time out at 60 s with 4 attempts, 4 at once.
5. **Where.** The changelog entry T14 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the retry-with-more-room path and the language ratio.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Whether real models stop being cut off; Hindi check on real lessons.
12. **Honest limits.** The language check is a heuristic, not proof.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
