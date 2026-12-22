# Phase 12, task 30: share a lesson

1. **Goal.** Let a person give a friend a read-only copy of one lesson, no account needed, and take it back later.
2. **Cause or need.** Everything was private to one account; there was no way to show a lesson.
3. **Approach.** A capability link: a secret random token maps to one lesson. The public routes accept only the token and return a trimmed copy; audio goes through the token so the main audio route stays closed.
4. **Built.** `ShareStore`, `share_routes`, `serve_wav` split out of the audio route, open path for `/shared/`, `ShareControl`, `SharedLessonPage`, route `#/shared/<token>`, docs.
5. **Where.** Changelog T30, `docs/SHARING.md`.
6. **Safety.** Owner checks reuse the ownership layer (404 for others); the token is validated by shape before lookup; data trimmed; revocation immediate; the token file is private.
7. **Tests.** Unit (store), real server with sign-in on (26 checks), frontend (control, page, route), accessibility of the public page.
8. **Run.** unit 692, integration 26, vitest, tsc, build, Playwright.
9. **Result.** Passed.
10. **Secret check.** Clean (tokens are not keys; none committed).
11. **Not checked.** Real devices; Windows build.
12. **Honest limits.** Anyone with the link can forward it; no expiry or view count; lesson text is AI-written from someone's notes and may quote them.
13. **Next.** Quiz mode with scores.
