# Phase 12, task 22: your own AI

1. **Goal.** The server needed a key in a file and could only use one provider.
2. **Cause or need.** The language model was chosen once at start-up.
3. **Approach.** See step 4; the design was chosen to be small, testable without a live model, and to fail with a plain message.
4. **What was built.** Settings -> Your own AI connects Gemini, Groq, OpenAI, OpenRouter, Ollama, LM Studio or any OpenAI-style address; Test, Save and use, Disconnect. The model is swappable at run time and goes first, with the server's own keys as backup. The key is sealed with AES-256-GCM and never sent to the browser. With sign-in on only `PODCLASS_ADMIN_USER` may change it. The server can start with no key.
5. **Where.** The changelog entry T22 in `CHANGELOG.md` lists the files and routes; the matching code is under `backend/src` and `frontend/src`.
6. **Safety.** Keys stay on the server; uploaded or spoken content is data, never instructions; only synthetic or consented voices are used.
7. **Tests written.** Unit tests for the store and the provider; a real server against a stand-in OpenAI server (wrong key refused, right key accepted, restart keeps it, key not readable in the file, non-admin 403).
8. **Run.** The suites named in the changelog entry were run before the commit (ASan/UBSan for the C++ tests).
9. **Result.** The behaviour above works against stand-in servers and in unit tests.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** Real Groq, OpenAI and Ollama.
12. **Honest limits.** Lessons need JSON in a given shape; small local models may fail and fall back to the server's key. Cloud voices and listening still use the server's Gemini key.
13. **Next.** The following task in the roadmap; this note is a short written-up summary, not a full lab notebook (it was written after the work, together with the other notes for tasks 10-25).
