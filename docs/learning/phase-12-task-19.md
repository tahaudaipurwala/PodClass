# Phase 12, task 19: the real podcast failure and a faster Agent

1. **Goal.** A 13-part podcast stopped at part 8 with 'Rate limit exceeded ... 10 requests per day'.
2. **Cause or need.** Google's free tier allows 10 requests per day per cloud-voice model, and the old code only recognised 'PerDay', so it said 'try again in a minute'.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** A used-up daily quota is recognised (case-insensitive), that model is set aside for an hour and the next is tried (`gemini-3.8-flash-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`); the message says it is a daily limit; the Podcast page explains it; parts already voiced are kept. Chat-style answers try the light model first and give up on a silent model after 25 s.
5. **Where.** The changelog entry T19 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests including 'when one model's daily quota is used up the next model speaks'.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** That the extra models accept your key or have separate quotas.
12. **Honest limits.** A 13-part podcast in a cloud-only language (Urdu) may still not finish on a free key; local voices do not have this limit.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
