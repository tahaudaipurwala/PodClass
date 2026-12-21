# Phase 12, task 10: voice fallback to Google cloud voices

1. **Goal.** A voice whose local model was missing (no local speech build, pack not installed) meant a lesson with no sound, and a failed local load stopped the whole server.
2. **Cause or need.** Local voice models are optional installs; the server treated a load failure as fatal.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** A fallback engine (`ITTSEngine::is_fallback()`) can voice any voice of a language it can speak when the voice's own model is missing; the Google engine does this with a stable, different cloud voice per person, in all 44 languages. The server now warns and carries on when local speech fails to load. `PODCLASS_GEMINI_BASE_URL` allows a proxy or a test server.
5. **Where.** The changelog entry T10 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the routed engine and the fallback choice; stand-in Google server for the engine's requests.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real Google voices (no key in the sandbox), how each language sounds, a human listening.
12. **Honest limits.** Cloud voices need a key and have free-tier limits (see task 19).
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
