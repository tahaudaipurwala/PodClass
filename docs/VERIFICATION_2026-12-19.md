# Verification report, 19 December 2026

Method: the real `podclass_server` (Linux, speech enabled: Kokoro, 17 Piper packs, Whisper) with a stand-in language model (`tools/smoke/fake_all.py`), plus Chromium against the real pages.

| Area | Result |
|---|---|
| API smoke (`tools/smoke/drive.py`) | 62/62: health, status, 44 languages, voice list, voice previews (en, de, hi, es, ru), lesson en/de with audio, lesson ja as text when no voice, bad input refused, tutor interrupt/ask/answer with audio/resume, review cards/grade/summary/episode, podcast 2 and 3 hosts script + render, Hinglish podcast refused, long session, library search, progress, bookmarks, agent tool call + approval, settings test, speech-to-text, bad image refused, delete |
| Sign-in mode | register (invite code), weak password, login, logout gate, lockout: pass |
| Browser (`tools/smoke/ui.cjs`) | 25/25: 44-language picker, German lesson, 6 pages render, settings test, agent, library, podcast, long session, no console errors, no sideways scroll at 360 px |
| Backend tests | 632 unit + 26 integration (ASan/UBSan) |
| Frontend tests | 346 Vitest, 57 Playwright |

Bugs found and fixed by this run: lesson failed outright when its voice failed (now kept as text); Settings said "English and Hindi" while 24 languages could be spoken; Gemini 503/overload gave up at once (now retries and falls back); `check-gemini.ps1` mojibake on Windows PowerShell 5.1.

## Second pass (same day)
- All 32 local voices re-synthesised through the real server and transcribed back by Whisper-small: every one spoke its own language; similarity to the written sentence ranged from 0.44 (ro-sam, varies between runs) to 1.00. Weakest: ro, hi-kabir, fa, fi, de-kim. A transcription test cannot prove a voice sounds natural.
- The 38 Google cloud voices show "unavailable" with no key, as designed; this machine cannot reach Google, so they are untested against the real service.
- Lesson -> podcast button added and checked in the browser (26/26 browser checks, 62/62 API checks).

## Third pass: engineering recheck (same day)
- Voice fallback: with no local speech at all, every voice is spoken by cloud voices; lessons, podcasts, tutor and previews produced audio (stand-in Google service). With local speech and cloud off: 62/62 API checks.
- Listening fallback (Gemini speech-to-text) added and unit-tested; end-to-end against the stand-in.
- Limits and safety (`tools/smoke/limits.py`): malformed/oversized bodies, path traversal (3 forms), silly inputs, injection text treated as data, 12 parallel lessons all complete, server alive after the burst, cancel, API key absent from every response and from the server log, SSE content type, half-open connection does not block others.
- ThreadSanitizer: 26 integration + 225 selected unit tests, no reports. ASan/UBSan: 639 unit + 26 integration. Frontend: 347 Vitest, 57 Playwright, 26 browser smoke checks.

## Not verified (cannot be from the build machine)
- Any real Gemini call (lessons, OCR, cloud voices); the `AQ.` key. Your 503 screenshot shows Google did answer, so the key is accepted for lessons.
- MSVC/Windows build of Phase 12 code, `run-dev.ps1`, `setup-speech.ps1` end to end.
- How voices sound to a human; lesson quality in each language from a real model.
- Real device (phone) behaviour; iOS needs macOS + Xcode.
