# Phase 12, task 24: viva and Socratic practice

1. **Goal.** Learning needs being asked, not only told.
2. **Cause or need.** Lessons were one-way.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** A viva writes 3-8 questions with a hidden rubric, grades each typed or spoken answer 0-3 and reveals the rubric after the answer; Socratic mode asks one guiding question at a time and never states the answer; both reuse the lesson as untrusted data. Exams belong to the account that made them.
5. **Where.** The changelog entry T24 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests with a scripted model; vitest; a real server with a stand-in model (18 checks).
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** How well a real model writes and grades; agreement with a human marker.
12. **Honest limits.** Exams live in memory and are lost on restart; marks are an AI's judgement.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
