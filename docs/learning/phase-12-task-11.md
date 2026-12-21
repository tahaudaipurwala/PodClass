# Phase 12, task 11: listening fallback and engineering recheck

1. **Goal.** Listening to the student needed a local Whisper model; without it the microphone features were off.
2. **Cause or need.** Only one speech-to-text engine existed.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Speech-to-text through Gemini when no local Whisper model is installed (any of 44 languages). The recording is sent to Google, and the page says so. A stress and safety run (`tools/smoke/limits.py`) tried malformed and oversized bodies, path traversal, 12 parallel lessons, key never in responses or logs, cancel, SSE and half-open connections.
5. **Where.** The changelog entry T11 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the engine choice; the smoke script against a real server with stand-ins.
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real Gemini transcription accuracy, accents, noisy rooms.
12. **Honest limits.** Sending audio to Google is a privacy trade-off; local Whisper stays the default when installed.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
