# Phase 12, task 23: own-voice studio

1. **Goal.** People wanted lessons read in their own voice, without breaking the rule against cloning without consent.
2. **Cause or need.** Voice cloning needs consent evidence and an engine.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** The My voice page records a sample and a spoken consent sentence; the server transcribes it and needs 70% of the words; the voice belongs to one account and is never chosen automatically; speaking is done by an optional Chatterbox add-on (MIT) at `PODCLASS_CLONE_URL`. See ADR 0010 and docs/OWN_VOICE.md.
5. **Where.** The changelog entry T23 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the service, the library and the WAV reader; real server with a stand-in add-on (18 + 10 checks).
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real Chatterbox (quality, CPU speed, whether its multilingual model takes a reference), speech-to-text accuracy on names, the page in a real browser.
12. **Honest limits.** The check proves someone read the sentence, not that the voice is theirs; English sentence only; no Urdu or Bengali.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
