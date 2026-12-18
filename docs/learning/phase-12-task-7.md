# Phase 12, task 7: 44 languages and one voice pack per language

## 1. Concept
Before this task only English, Hindi and Hinglish existed; every other part of the screen said "not available". Now a **language** (what the model can write) is separated from a **voice** (what can read it aloud). Any of 44 languages gets a lesson; a language is spoken only when a voice that passed our checks exists for it. The student is told which case applies, never left with silence.

## 2. Architecture
`domain/languages` (one table: name, script, espeak code, Whisper code) -> prompts, script checks, voice list, speech-to-text, frontend picker. `domain/voice` lists voices; each names its model (`engine`). `MultiEngine` sends a request to Kokoro or to the voice's own **pack** (loaded the first time it is used).

## 3. Workflow
Pick language -> lesson prompt says "write in <language>, own script" -> model answers -> `language_check` compares the share of letters in the language's script -> text goes to the voice's engine -> audio. Text-only languages stop after the check.

## 4. Technology
Kokoro (Apache-2.0) for en, hi, es, fr, it, pt. Piper voice packs (run by the same sherpa-onnx library) for 17 more languages. espeak-ng turns text into phonemes; the Ukrainian pack was trained on letters, so it gets text, not phonemes. Whisper multilingual (tiny/base/small) for speech-to-text.

## 5. Files
`backend/src/domain/languages.{hpp,cpp}`, `voice.cpp`, `providers/sherpa/sherpa_tts_engine.cpp` (PackEngine, MultiEngine), `services/language_check.cpp`, `lesson_prompt.cpp`, `api/voice_routes.cpp` (`GET /api/v1/languages`), `frontend/src/voice/{languages.ts,LanguageSelect.tsx}`, `scripts/setup-speech.ps1`, `scripts/run-dev.ps1`, `docs/speech-samples/`.

## 6-7. Important code
`Languages::all()` is the single list; `schemas/lesson.schema.json` must list exactly its codes (a test enforces it). `MultiEngine::synthesize` routes on `request.engine`. A voice pack counts as installed only if its folder exists, so a half-installed machine greys out single voices, not whole languages.

## 8. Run
`.\scripts\setup-speech.ps1`, rebuild once with `-DPODCLASS_WITH_SHERPA=ON`, then `.\scripts\run-dev.ps1` (it rebuilds and stops any old server first). Settings shows spoken languages.

## 9. Expected output
Startup prints "Speech: N language(s) can be spoken: ...". The language picker is grouped Europe / Asia / Middle East and Africa; text-only ones say so.

## 10. Debug
"no such endpoint" = an OLD server is running (the page now says this in words). Language shows "text only on this server" = its voice pack folder is missing or espeak-ng is not found. Ukrainian silent = pack fed phonemes instead of letters (fixed).

## 11. Test
618 backend unit (new: languages, generic script check, schema == catalogue), 26 integration, 346 web, 57 browser. **Real audio check on Linux**: every shipped voice was synthesised by the real server and transcribed back by Whisper-small; four whole lessons (de, ru, tr, es) went through the real pipeline. Results: `docs/speech-samples/README.md`.

## 12. Next
Voices for Japanese, Chinese, Korean, Arabic, Indonesian, Bengali, Tamil and others need a licensed model; options: Kokoro's Japanese/Chinese path (needs its own text frontend), or a cloud voice (Gemini TTS) as an opt-in provider.

## 13. Git
Commit "Phase 12 T7: 44 languages, voice packs, honest language list".

## Honest limits
- A machine transcribing the audio is **not** a listener. Nobody has listened to these voices yet; accents and naturalness are unjudged. Slovak, Hungarian, Persian and Finnish scored only 0.57-0.79.
- Not verified: the Windows build of this code (MSVC), `setup-speech.ps1`, espeak-ng on Windows, a real Gemini model writing lessons in these languages (the lesson text in the tests came from a fake model), script checks on real model output.
- Latin-script languages (German vs French vs Dutch) cannot be told apart by script; a model answering in the wrong Latin language would pass the check.
- Egyptian Arabic is written Egyptian but there is no Arabic voice at all now (licence), so it is text-only. Hinglish and podcasts: podcasts/sessions refuse Hinglish (one text per turn).
- Single-voice languages: podcast hosts share one voice.
- 6 voices were removed because they sounded like noise; 5 more for licence reasons. Dataset licences were read from model cards, not audited.
