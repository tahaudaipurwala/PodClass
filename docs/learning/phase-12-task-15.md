# Phase 12, task 15: one stuck job cannot block the rest

1. **Goal.** One hung job queued everything behind it.
2. **Cause or need.** Each job pool had a single worker and no time limit.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Every pool has a time limit (lesson 12 min, podcast script 8, voicing 20, session 40, answer 5) enforced by a watchdog that fires the job's stop token; the error says 'took longer than N minutes'. More workers (lessons 3, scripts 2, voicing 2). The 'not in the requested language' check became a soft heuristic with one repair call for English, Hindi and Hinglish only. `tools/smoke/chaos.py` with `FAKE_TTS_DELAY` and `FAKE_TTS_429_EVERY` tests slow and rate-limited voices.
5. **Where.** The changelog entry T15 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the watchdog; the chaos script end to end.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real long jobs on a slow network.
12. **Honest limits.** Time limits are guesses for a normal PC; slow hardware may need larger ones.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
