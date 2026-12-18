# Phase 12, task 8: Google cloud voices for the languages with no free local voice

## 1. Concept
Local voices cover 24 languages. Japanese, Chinese, Korean, Arabic, Indonesian, Bengali, Tamil, Telugu, Marathi, Urdu, Thai, Mongolian, Greek, Georgian, Kazakh, Nepali, Swahili, Malayalam and Catalan had no voice that passed our licence and listening checks. Google's Gemini speech models speak 130+ languages and use the same key as the lessons, so they fill the gap as **cloud voices**.

## 2. Architecture
`GeminiTtsEngine` (engine id `gemini-tts`) + `RoutedTtsEngine` (sends a request to the first engine whose `has_engine(request.engine)` is true) next to the local Kokoro/Piper engine. Voices `<lang>-kore` and `<lang>-puck` carry `engine = gemini-tts`.

## 3. Workflow
Lesson text -> voice id -> router -> Gemini `POST /v1beta/interactions` (key in the `x-goog-api-key` header, never the URL) -> base64 WAV/PCM -> float samples -> the normal audio pipeline. If the endpoint is missing (404/405) it switches once to `generateContent` with the older model. 429 waits and retries up to 3 times.

## 4. Technology
Google Gemini speech generation (docs fetched 2026; 30 prebuilt voices, 24 kHz mono 16-bit). Text is split at sentence ends (about 1800 bytes per request) and the clips joined.

## 5. Files
`providers/gemini/gemini_tts_engine.*`, `providers/routed_tts_engine.hpp`, `util/base64.*` (decode), `app/provider_factory.*`, `domain/voice.cpp`, `config/settings.*`, `tests/unit/gemini_tts_test.cpp`, `scripts/check-gemini.ps1`, `LICENCE_INVENTORY.md`.

## 6-7. Important code
`parse_tts_response` accepts both Google shapes (new `steps[].content[]` with `type:"audio"`, old `inlineData`), reads the sample rate from the MIME type, and refuses anything else with a clear error. Errors never contain the key (tested).

## 8. Run
Put the key in `backend\.env` as `GEMINI_API_KEY=...`, run `.\scripts\check-gemini.ps1`, then `.\scripts\run-dev.ps1`. Disable with `PODCLASS_CLOUD_VOICE=off`.

## 9. Expected output
Startup line "Speech: 44 language(s) can be spoken". With cloud off: 24. Voices of cloud languages show `available:false` instead of silently failing.

## 10. Debug
Run `check-gemini.ps1`; step [3] prints Google's own error (401 key type, 403 permission, 404 model name, 429 quota).

## 11. Test
Unit tests with a fake HTTP client: both response shapes, stereo, bad base64, header-only key, 404 fallback, 429 retry, 401 message, router. Full suites: 629 unit + 26 integration pass under ASan/UBSan. Server started with a fake key lists cloud voices available; with cloud off, unavailable.

## 12. Next
Listening test by a human speaker per cloud language; per-language quality notes in the UI.

## 13. Git
Commit "Phase 12 T8: Gemini cloud voices".

## Honest limits
- **No real Gemini call has ever been made** by me (no key, sandbox blocks Google). Request/response shapes follow Google's documentation and are tested only against fakes. Whether an `AQ.` key is accepted is Google-side and unverified; `check-gemini.ps1` will show it.
- No human has listened to any voice, local or cloud.
- Cloud voices send lesson text to Google and may count against free-tier limits.
- Not built or run on Windows/MSVC by me.
