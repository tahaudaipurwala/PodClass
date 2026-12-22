# Phase 12, task 28: refreshable study pack (PDF and PowerPoint)

1. **Goal.** One page that turns a finished lesson into a revision pack, as a PDF and as a PowerPoint, that can be rebuilt on demand.
2. **Cause or need.** Revision material was spread over lesson, map and review cards.
3. **Approach.** No new server code. Build a plain "pack" object from data the app already has; render it three ways: on screen, through print (PDF), and as .pptx.
4. **What was built.** `frontend/src/pack` (builder, pptx maker), `StudyPackPage`, route `#/pack/<id>`, print style, lesson link.
5. **Where.** Changelog T28.
6. **Safety.** Nothing is uploaded; text is placed in slides as data. pptxgenjs loaded only on click.
7. **Tests written.** Builder rules (markup stripping, own-lesson cards only, sentence-safe cuts), a real .pptx opened and read back, page behaviour incl. partial failure and unfinished lessons, router, and an end-to-end run with a real print-to-PDF.
8. **Run.** 397 frontend tests, tsc, build with bundle check, Playwright accessibility/lesson/pack suites, OOXML validator, LibreOffice render.
9. **Result.** Passed.
10. **Secret check.** Clean.
11. **Not checked.** Real PowerPoint; other browsers' print; AI quality of map and questions.
12. **Honest limits.** PDF is made by the browser's print dialog, not a one-click download. Long parts are shortened. "Refresh" regenerates the map with the AI (uses quota).
13. **Next.** More high-level features as the user chooses.
