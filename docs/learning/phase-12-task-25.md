# Phase 12, task 25: live character call and bug sweep

1. **Goal.** Feature 6: talk with an animated character, hear it answer, and practise a language with meanings and corrections.
2. **Cause or need.** Needed a fast turn loop, a face, and a listening loop that does not hear itself.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** `LiveService` asks the model in a labelled plain-text format (SAY, EXPLAIN, FIX) so it stays in the fast lane and works with small models, then speaks `SAY` with a voice chosen per character. The page runs greet, speak, listen (stops after a 1.4 s pause), transcribe, think, speak; the microphone is off while the character speaks; Interrupt, Mute and typing are always available; an SVG face moves its mouth with the loudness read from an analyser. The sweep fixed eight bugs (see the changelog).
5. **Where.** The changelog entry T25 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** 679 unit, 26 integration, 366 frontend tests; a real server with a stand-in model (13 checks) including real local speech.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** A real model's replies, a real microphone (pause timing, noise), a real browser or phone, real turn time with Google.
12. **Honest limits.** Not a continuous stream; the mouth follows loudness not speech sounds; you cannot interrupt by speaking.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
