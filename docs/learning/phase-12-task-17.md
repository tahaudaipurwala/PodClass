# Phase 12, task 17: Check everything: measure, do not guess

1. **Goal.** Nobody knew which step of the Google chain failed.
2. **Cause or need.** Failures were reported as one generic error.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Settings -> Check everything runs eight real, timed calls (key accepted, short, long, structured, a real lesson with the Lesson page's own prompt and schema, a real 3-host script, default voice, cloud voice), explains each failure in plain words and has a Copy report button (`POST /api/v1/status/diagnose?step=`).
5. **Where.** The changelog entry T17 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Run against the stand-in Google server including a wrong key.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** A report from your real key. I still do not have it.
12. **Honest limits.** Each step costs real requests on a free key.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
