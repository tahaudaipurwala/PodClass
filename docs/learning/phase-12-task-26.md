# Phase 12, task 26: concept map, claim checking, PDF import

1. **Goal.** Three study tools: see a lesson as a map, check a text against a source, and start a lesson from a PDF.
2. **Cause or need.** Lessons were linear; claims could not be checked; notes had to be typed or photographed.
3. **Approach.** Keep the AI's part small and check what it returns with ordinary code.
4. **What was built.** The server cleans the AI's map before drawing; claim verdicts depend on a quote the server finds in the source itself; PDF text is read in the browser with PDF.js loaded on demand. The production build's leak check also failed since task 22 and was fixed without weakening it.
5. **Where.** Changelog entry T26; code in `backend/src/services` (`concept_map_service`, `claim_service`), `frontend/src/pdf`, `frontend/src/map`, and the three pages.
6. **Safety.** Texts, sources and PDFs are data, never instructions; the PDF never leaves the browser.
7. **Tests written.** Unit tests for cleaning, quote checking and the caches; vitest for layout, pages and PDF reading (including the real PDF.js on real PDF files); a real server with a stand-in AI (12 checks).
8. **Run.** 687 unit (ASan/UBSan), 26 integration, 381 frontend tests; `npm run build` with its bundle check.
9. **Result.** All of the above passed.
10. **Secret check.** `git grep` for key patterns was clean before the commit.
11. **Not checked.** A real model's maps and claim lists; PDFs with two columns or right-to-left text; a real browser.
12. **Honest limits.** A quote that exists can still be out of context; scanned PDFs need the photo import.
13. **Next.** Feature 10: accessibility tests and MP3/ZIP export.
