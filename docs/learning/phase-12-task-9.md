# Phase 12, task 9: speed, voice reasons, more voices

1. **Goal.** Lessons, podcasts and agent answers took about ten minutes; some lessons had no sound and did not say why; a podcast failed on an empty title; the voice list was short.
2. **Cause of the wait.** Each model call waited up to 120 s and then retried, and each voice clip was rendered one after another.
3. **Model wait.** Requests ask Gemini for low thinking effort. If a model answers 400 about thinking, the request is resent without it and the choice is remembered. The wait limit is 75 s.
4. **Parallel speech.** `ITTSEngine::parallelism()` is 1 for local engines and 4 for the cloud engine. Lessons and podcasts start the next few clips ahead and use them in order.
5. **Why no sound.** If the voice fails, the lesson keeps its text and stores the reason in the lesson (completed lessons reuse the error columns). The lesson page shows it.
6. **Podcast title.** `script_from_json` trims the title, falls back to the first spoken line or "Podcast", and cuts at 120 bytes on a character boundary.
7. **Voices.** At first use the library adds Kore, Puck, Aoede, Charon, Leda, Fenrir, Zephyr and Orus for every language that has a sample sentence. They come after the hand-written table, so default voices do not change.
8. **Pages.** Review, Agent and Settings were reworked (see the changelog).
9. **Tests.** Unit tests for title repair, thinking fallback, the stored voice reason; the voice-inventory test accepts the generated cloud ids.
10. **Run.** 641 unit + 26 integration tests (ASan/UBSan), TSan on integration and 143 selected unit tests, 347 Vitest, 62 API checks against a stand-in Google server.
11. **Result.** With the stand-in, six lesson parts were voiced in about 75 ms at four at a time.
12. **Not checked.** Real Gemini speed (the sandbox cannot reach Google), whether `thinkingLevel` is accepted by your model, how the 368 cloud voices sound in each language, the Windows build, a human listening.
13. **Honest limits.** The ten-minute wait may also come from Google being busy; the Test button in Settings shows the real model time. Parallel requests can hit free-tier rate limits; a 429 is retried and finally reported as the reason.
