# Phase 12, task 27: accessibility tests and podcast MP3/ZIP export

1. **Goal.** Make sure the new pages pass the accessibility checks, and let people take a podcast away as MP3 or as a ZIP with parts, script and subtitles.
2. **Cause or need.** The accessibility suite only covered four pages; podcasts could only be downloaded as one big WAV.
3. **Approach.** Extend the existing automated suite to the new pages and fix what it finds; write the ZIP file ourselves (a ZIP is a list of files with checksums) and encode MP3 in the browser so no audio leaves the device.
4. **What was built.** `frontend/src/export/` (zip, wav reader, mp3, subtitles, the buttons); fixes in `App.tsx` (page title), `MyVoicePage.tsx` (one main area), `styles.css` (picker reflow); mock server endpoints; the stale podcast test.
5. **Where.** Changelog T27; `frontend/src/export`, `frontend/e2e`.
6. **Safety.** Nothing is uploaded; the encoder is loaded only on click; LGPL library listed in the licence inventory.
7. **Tests written.** CRC check value, WAV parsing, MP3 length, subtitle timing, both buttons including a failure; 54 accessibility checks.
8. **Run.** 389 frontend tests, tsc, build with bundle check, all Playwright suites.
9. **Result.** Passed. External checks: Python `zipfile.testzip()` and `ffprobe` accepted our files.
10. **Secret check.** `git grep` for key patterns clean.
11. **Not checked.** MP3 export in a real browser; screen readers.
12. **Honest limits.** Automated tools find only part of accessibility problems. The ZIP is uncompressed (large). MP3 is lossy and mono.
13. **Next.** Feature 11: refreshable study pack (PDF and PPTX).
