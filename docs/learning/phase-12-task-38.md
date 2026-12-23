# Phase 12, task 38: empty-screen protection and motion

1. **Goal.** No more empty black pages; richer motion; a plan for a hackathon.
2. **Cause or need.** The user saw a black page on reload. I could not reproduce it, but the app had no error screen at all.
3. **Approach.** Probe 16 routes x light/dark x phone/desktop with reloads; add an error boundary; paint a start screen in index.html; small motion layer that respects reduced motion.
4. **Built.** `ui/ErrorBoundary.tsx`, `ui/motion.ts`, `LanguageStrip`, CSS, `index.html`, `docs/HACKATHON.md`.
5. **Where.** Changelog T38.
6. **Safety.** The error screen shows only the short message (never keys, which are not in the browser). No third-party code or assets.
7. **Tests.** 3 unit tests for the boundary; all end-to-end suites.
8. **Run.** tsc, vitest, build, Playwright.
9. **Result.** Passed. Black page not reproduced in the test setup.
10. **Secret check.** Clean.
11. **Not checked.** Real phones, Safari, the original black-page cause.
12. **Honest limits.** A fix for an unconfirmed cause is a guess until the user confirms it is gone.
13. **Next.** Deeper bug sweep on every page (forms with bad input, offline, slow network); user checks on localhost.
