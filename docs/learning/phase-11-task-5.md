# Phase 11, Task 5 — Known limitations, full re-run, review

## 1. Concept
Release confidence is an honest statement of what was tested, how, and what is still unknown. A project README that says "all done" when it is not is a defect.

## 2. Architecture
No code: documentation plus one full run of every automated suite.

## 3. Workflow
re-run all suites on the final commit → record results → rewrite README status and add "Known limitations" → write the review with criteria marked only by evidence → leave the release tag to the owner.

## 4. Technology
ASan/UBSan and ThreadSanitizer builds, Vitest, Playwright, `scripts/security-scan.sh`.

## 5. Files
`README.md`, `docs/PHASE_11_REVIEW.md`, `PROJECT_PLAN.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`.

## 6–7. Explained
- The README status was months out of date (it said Phase 4); stale status text misleads readers more than missing text.
- **Why no `v1.0.0`:** a version number is a promise. The review lists what would have to be true first.
- ThreadSanitizer is a second, different sanitizer from ASan: it detects data races between threads. The server uses threads (SSE, jobs), so a clean TSan run matters.

## 8–9. Run and expected
`podclass_unit_tests`, `podclass_integration_tests` in the ASan and TSan builds; `npx vitest run`; `npx playwright test`; `bash scripts/security-scan.sh`. All pass (see the review §2).

## 10. Debug
A TSan run prints `WARNING: ThreadSanitizer`; count them with `grep -c`. A sanitizer build must be configured with its own build directory (flags differ).

## 11. Test
The review's §2 table is the test record.

## 12. Next
The final study pack: a PowerPoint deck and a PDF built from `docs/learning/*` and the phase reviews.

## 13. GitHub
Commit "Phase 11 task 5: known limitations, full re-run and Phase 11 review".

## Honest limits
Everything in README "Known limitations". The Windows build and real-voice runs were not repeated in this task.
