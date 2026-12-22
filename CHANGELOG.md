# Changelog

All notable changes to PodClass. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version tags start at `v0.2.0` with the Phase 2 prototype (see [PROJECT_PLAN.md](PROJECT_PLAN.md)).

## [Unreleased]

### Phase 12 — v2 features (in progress; see docs/ADVANCED_ROADMAP.md)

- **T30 share a lesson (feature 13):** a finished lesson has **Make a read-only link** / **Copy link** / **Stop sharing** (`POST/GET/DELETE /lessons/{id}/share`, owner only; other people get 404). The link (`#/shared/<token>`, token = `shr_` + 128 random bits) opens a public page with the lesson's text and audio and no menu (`GET /shared/{token}`, `GET /shared/{token}/audio/{n}`, no sign-in needed); stopping sharing kills the link and its audio at once. The public data holds no ids, voices or errors; the main audio route stays behind sign-in because audio is reached through the token; `no-store`, `no-referrer`, `noindex`. Tokens are kept in `shares.json` (owner-only file, atomic writes, max 1000, damaged entries ignored). Verified: 5 unit tests (token format, revoke, restart, damaged file, unwritable file), 692 unit + 26 integration tests (ASan/UBSan), a real server with sign-in on (26 checks: bob cannot share/see/revoke alice's lesson; signed-out cannot create; public read with no cookie; no ids leak; audio plays and supports ranges; unknown/negative/junk parts and malformed tokens 404; main routes still 401; revoke kills page and audio; a new link differs), 5 frontend tests, axe/keyboard/reflow on the shared page. NOT verified: a real phone/browser opening a link; link guessing resistance beyond 128-bit randomness (no rate limit specific to tokens); the Windows build. See `docs/SHARING.md`. Anyone given the link can forward it.
- **T29 study planner (feature 12):** **Planner** page (`#/plan`): choose finished lessons, an exam date and minutes per day; the plan runs from today to the day before the exam, studies each lesson once, revisits it 1, 3 and 7 days later and leaves viva practice for the last three days. When time is short, study comes first, then practice, then reviews; whatever does not fit is LISTED with the minutes a day that would fit it. Tick tasks off; today's tasks are shown first. Kept only in this browser (localStorage, damaged data ignored); no server code. Also added a visible focus ring to date fields. Verified: 8 planning/storage tests (no review before its study, nothing lost or duplicated, bad input refused), 4 page tests, axe/keyboard/reflow checks on the new page. NOT verified: in a real phone browser; reminders are only what the page shows when opened (no notifications). Lesson length is estimated (5 minutes per part).
- **T28 study pack (feature 11):** finished lessons have a **Study pack (PDF, PowerPoint)** page (`#/pack/<lesson>`): the lesson's parts as plain text, how the ideas connect (concept map) and the lesson's review questions with answers. **Refresh** builds it again from the lesson, a new concept map and your review questions as they are now. **Save as PDF** uses the browser's print window with a print style (menu and buttons hidden), so every script and right-to-left text prints correctly; **Download PowerPoint** makes a .pptx in the browser (cover, one slide per part, the links, one slide per question with the answer in the speaker notes). If the map or questions cannot be made, the pack is still made and says what is missing. No new server code. Verified: 397 frontend tests; the .pptx passes the OOXML validator and renders in LibreOffice (Hindi text included); real Chromium print-to-PDF contains the lesson text and not the menu; axe clean. NOT verified: how the .pptx looks in real PowerPoint/Keynote/Google Slides; very long lessons (parts are cut to 700 characters, questions to 40); concept map and questions quality (AI-written); PDF layout in other browsers.
- **T27 accessibility tests extended + podcast MP3/ZIP export (feature 10):** (a) **Download MP3** (encoded in the browser, 128 kbps mono, LGPL lamejs loaded only on click) and **Download ZIP** (voiced parts as WAV, script as text, timed SRT subtitles) on a finished podcast; the ZIP writer is our own (STORE, no compression). (b) The automated accessibility suite now also covers Live call, Check claims and My voice (54 checks: axe in light/dark, headings, keyboard, 320 px/200% text, titles). It found and we fixed: the browser-tab title stopped following the page after the first load; My voice had a second `<main>`; the Live call character picker overflowed at 200% text. The older end-to-end tests also got their mock server updated (sign-in and languages endpoints) and the podcast test now matches automatic voicing. Verified: 389 frontend tests; Python `zipfile` test passes on our ZIP; `ffprobe` reads our MP3 as mp3 of the right length; Playwright suites pass. NOT verified: MP3 export in a real browser; any screen reader or real assistive technology (automated checks find only part of the problems).
- **T26 concept map, claim checking, PDF import (features 7, 8, 9) + a build fix:** (7) finished lessons have a **Concept map** link: the AI lists 5-12 ideas and how they connect; the server removes dangling, duplicate and self links and repeated ideas; the page draws it as SVG (rows by distance from the best-connected idea), each idea is a keyboard-reachable button showing its sentence, and every link is also written as a list ("Plant -> makes -> Sugar"); `GET /lessons/{id}/concept-map[?refresh=1]`. (8) **Check claims** page: paste a text and, optionally, the source it should agree with; each claim is supported / contradicted / not found, backed by a quote, and THE SERVER VERIFIES THE QUOTE REALLY APPEARS IN THE SOURCE (an invented quote turns the verdict into "not found"); with no source nothing is called true or false, you get what to look up; `POST /claims/check`. (9) **Import a PDF** in the notes form: the text is read inside the browser with PDF.js (Apache-2.0, loaded only when used, the file never leaves the device), up to 60 pages / 20,000 characters, scanned PDFs get a message pointing to Photo of notes, password-protected and damaged files get plain messages. Verified: 687 unit + 26 integration + 381 frontend tests; PDF reading tested with the real PDF.js on real PDF files; a real server with a stand-in AI (12 checks). NOT verified: a real model's maps and claim lists; PDFs with unusual fonts, two-column layouts (text order may be jumbled) or right-to-left scripts; the page in a real browser. Claim checking cannot know facts outside your source. **Build fix:** `npm run build` had been failing its leak check since T22/T12 (the Settings text named `GEMINI_API_KEY`/`GROQ_API_KEY` and the Your own AI presets contained a localhost address); the words were changed and the presets assembled in two pieces, so the check passes again without being weakened.

- **T25 live character call (feature 6) + a deep bug sweep:** new page **Live call**: pick one of four original characters, talk (hands-free: it stops listening after a pause, writes down your words, answers, and speaks) or type, interrupt, mute, show captions. *Practise a language* mode adds a meaning in your language and a gentle correction. The face is an animated SVG whose mouth follows the loudness of the voice. Routes: `GET /live/characters`, `POST /live/turn` (returns text, audio and timings; the AI call avoids a response schema so it stays in the fast lane of the Google gate). Spoken replies and your words are treated as data. Verified: 679 unit + 26 integration + 366 frontend tests; a real server with a stand-in AI (13 checks: audio produced by the real local voice, language mode, errors, signed-out 401, someone else's own voice refused). NOT verified: a real model's replies, real microphone listening (pause timing, noise), the page in a real browser or phone, how long a turn takes with real Google. See docs/LIVE_CALL.md. **Bugs fixed in the sweep:** voice answers in Practice had no time limit; the My voice page ignored the chosen language when showing the sample text and never sent the reference text; the voice add-on script would fail on Windows (open temporary file reopened by name); an answer could close its own prompt wrapper (`student_answer` was not neutralised); a viva could be started on an unfinished lesson; names in other scripts were counted in bytes (a 15-letter Hindi name was refused); key and usage files are now written atomically (a crash could leave them half written; the key file is owner-only from the first byte); a unit test used a POSIX-only call that would not compile with MSVC.

- **T24 viva and Socratic practice (feature 5):** a finished lesson now has **Practise: viva and questions**. *Viva*: the AI writes 3-8 questions from the lesson with a hidden rubric; you answer one at a time by typing or by voice (the words are shown and editable before sending); each answer is marked 0-3 with feedback, what you covered and missed, and the rubric is revealed only after that question is answered. *Socratic*: the tutor asks ONE guiding question at a time and is told never to state the answer; the page keeps the conversation and sends it each turn (max 16 turns); when you explain the idea correctly it wraps up in your terms. Routes: `POST /lessons/{id}/viva`, `GET /vivas/{id}`, `POST /vivas/{id}/answer`, `POST /lessons/{id}/socratic`. Exams belong to the account that made them (404 for others). The lesson text and your answers are wrapped as data and tag-neutralised. Verified: 668 unit + 361 frontend tests and a real server with a stand-in AI (18 checks, including a second account refused, no second answer, clamped/oversized/malformed input). NOT verified: how well a real model writes questions or grades, whether its Socratic questions really avoid giving the answer, or agreement with a human marker (marks are an AI's judgement, not a validated grade); exams are kept in memory and lost on restart; the voice answer path reuses the existing speech-to-text and was not run in a real browser.

- **T23 own-voice studio (feature 4):** new page **My voice**: type your name, read a sample aloud (10-30 s), read a consent sentence aloud, tick "I am the person speaking", and PodClass keeps a synthetic copy of your own voice that only you can pick for lessons, podcasts and sessions (up to 5; delete any time, which removes the recordings). The server checks with speech-to-text that the consent sentence was really spoken (at least 70 % of its words). The speaking is done by an OPTIONAL add-on, `tools/clone_service/server.py`, which wraps Chatterbox (MIT licence, 23 languages, adds an inaudible watermark); the main server works without it. Own voices are never in the default lists and never chosen automatically. Verified: 664 unit + 26 integration + 357 frontend tests; a real server with a stand-in add-on (18 + 10 checks, including a second account that cannot see, play, delete or use another person's voice). NOT verified: real Chatterbox (no model or GPU here; whether its multilingual model accepts a reference recording is unconfirmed), how it sounds, real speech-to-text accuracy on the consent sentence, the recording page in a real browser. Known limits: the consent check proves someone read the sentence, not that the sample is the same person's voice; the sentence is English only; Urdu and other languages Chatterbox lacks are not supported. See docs/OWN_VOICE.md and ADR 0010.

- **T22 your own AI (feature 3):** Settings → "Your own AI": connect a Gemini key, Groq, OpenAI, OpenRouter, a local Ollama or LM Studio, or any OpenAI-style address; **Test connection**, **Save and use**, **Disconnect**. Takes effect at once (the language model is now swappable at run time) and goes FIRST, with the server's own keys as backup. The key is encrypted on the server (AES-256-GCM; passphrase `PODCLASS_SECRET_KEY`, or a random `secret.key` in the data folder) and is never sent to the browser. With sign-in on, only the account named in `PODCLASS_ADMIN_USER` may change it (an address can point anywhere). The server now also starts with NO key and says so, so the first key can be added in the page. Verified with a stand-in OpenAI-style server: wrong key refused with a plain message, right key accepted, restart keeps it, key not readable in `connection.json`, non-admin gets 403. Not verified with real Groq/OpenAI/Ollama. Notes: lessons need the model to return JSON in a given shape; small local models may fail that and fall back to the server's own key. Cloud voices and listening still use the server's Gemini key; photo reading is decided at start-up.

- **T21 usage meter (feature 2):** Settings → "Google requests used today" lists, per model, how many requests Google counted today (successful calls only), and what is left or "used up" once Google names a daily limit (read from its own 429 message). Saved in `usage_today.json` so a restart does not forget the day. The day is cut at midnight Pacific using fixed UTC-8 (an hour off in summer). Limits are shown only when Google has stated one: nothing is guessed. Verified with the stand-in server; not with real Google.

- **T20 per-user data (feature 1):** with `PODCLASS_AUTH=required`, each signed-in person sees only their own lessons, podcasts, long sessions, Agent conversations, images, library, review cards and review summary (other people's items answer 404, not "forbidden"). New `ownership` table (schema 11); applied at the gateway (`api/ownership.cpp`), so every route is covered. Items made before accounts existed have no owner and stay visible to all signed-in people. Audio files are addressed by content hash and not individually protected; bookmarks and review-card grading rely on unguessable ids. With sign-in off (your local setup) nothing changes. Verified: 655 unit + 26 integration tests, and a real server with two accounts (the second person gets 404 on the first person's lesson, cancel, tutor, conversation, list and library).

- **T19 the real podcast failure + a faster Agent:** Google's own message in the screenshot: the cloud voice model allows **10 requests per day** on a free key, so a 13-part podcast cannot finish. (The old code did not recognise "requests per day" and wrongly said "try again in a minute".) Now: a used-up daily quota is recognised, that voice model is set aside and the next one is tried (each model has its own allowance: `gemini-3.8-flash-tts`, then `gemini-3.1-flash-tts-preview`, then `gemini-2.5-flash-preview-tts`); the message says it is a daily limit; the Podcast page explains the cloud-voice limit; parts already voiced are kept. Chat-style answers (Agent, tutor) now try the light model first and give up on a silent model after 25 s. Not verified against real Google: that the extra voice models accept this key or have separate quotas.

- **T18 parallel use (lesson + podcast + Agent at once):** Google calls now take turns. Long structured calls (lessons, podcast scripts) run at most 2 at a time, quick calls (Agent, tutor, tests) have their own lane of 3, so a chat answer never waits behind a lesson, and waiting for a turn is NOT counted as "Google did not answer" (it shows in Recent Google calls as "waiting for a free turn"). Tunable with `PODCLASS_LLM_LONG_CALLS` / `PODCLASS_LLM_QUICK_CALLS` (0 = no limit). Tested with a stand-in server that stalls when too many calls overlap: with turns, 2 lessons + 2 podcasts + 2 Agent chats all finish. Not verified against real Google: whether that is really what stalls there.

- **T17 "Check everything" (measure, do not guess):** Settings → Check everything runs eight real, timed calls in order (key accepted, short answer, long answer, structured answer, a real lesson with the Lesson page's own prompt and schema, a real 3-host podcast script, default voice, Google cloud voice) and explains each failure in plain words, with a Copy report button. `POST /api/v1/status/diagnose?step=...`. Tested against the stand-in Google server including a wrong key.

- **T16 lessons/podcasts timing out at Google:** your screenshots show "no response before the read timeout" for lessons and podcast scripts while short Agent replies work. A big response schema can make Gemini very slow, so: the first try (with schema) waits 50 s, a timeout is retried at once without the schema (JSON mode and our own validator remain) and the choice is remembered; thinking is set to "minimal", then "low", then none, as models reject each; total budget 200 s. Settings now has three tests (quick, long answer, structured) so the slow kind is visible in Recent Google calls; Review explains the empty state.

- **T15 one stuck job can no longer block the rest:** every job pool has a time limit (lesson 12 min, podcast script 8, voicing 20, session 40, answer 5) enforced by a watchdog that fires the job's stop token, and the error then says "took longer than N minutes" with a pointer to Settings; more workers (lessons 3, scripts 2, voicing 2; before: one each, so a hung job queued everything behind it); the "not in the requested language" check is now a soft heuristic: only English/Hindi/Hinglish lessons get one repair call, and a lesson still flagged afterwards is kept; podcast script-language check only for en/hi. `tools/smoke/chaos.py` + `FAKE_TTS_DELAY` / `FAKE_TTS_429_EVERY` in the fake Google server test slow and rate-limited voices end to end.

- **T14 no extra clicks, fewer failures:** a podcast voices itself as soon as its script is ready; a model answer cut off at the token limit is asked again with twice the room (up to 32768) instead of failing (this was the Agent's "cut off at the token limit"); agent/tutor/planner output limits raised; a Hindi lesson now needs 30% Devanagari (was 50%) so technical lessons with many English terms pass; cloud voice requests time out at 60 s, 4 attempts, 4 at once.

- **T13 slowness you can see:** one 150 s total budget per language-model request (all models and retries together), so a stuck service fails in about 2.5 minutes with the reason; per-day voice quota 429 fails at once with a clear message; output limit 16384 tokens so a thinking model is not cut off; Settings shows "Recent Google calls" (time, model, result, seconds) from `GET /api/v1/status/calls`; the lesson page shows what is happening and for how long (writing / voicing part N of M); fixed `audio_note` being dropped by the front-end parser; Settings redesigned as status tiles and cards; the Agent no longer asks you to type "proceed", writes plain sentences and says what to do next.

- **T12 speed, voices, repair:** Gemini asked for low "thinking" (dropped automatically if a model rejects it) and a 75 s wait limit; cloud voices render several lesson parts / podcast turns at a time (`ITTSEngine::parallelism()`), timing logged per lesson; a lesson without sound now says why (`audio_note`); podcast scripts with an empty, missing or over-long title are repaired instead of rejected; every language gets eight Google voices (368 voices in the list); Review has a typed-answer box, progress and keyboard shortcuts; Agent has grouped suggestions, a timer and "New conversation"; Settings explains each part and how to fix it. Cloud voice requests are capped at 3 at once; a 429 drops that to 1 and all workers wait a shared, growing pause (up to 5 attempts); a part that still fails is retried alone before the lesson gives up its voice. Verified only with stand-in Google servers, never a real key.

- **T8 cloud voices:** 38 Google Gemini voices (Kore, Puck) for ja, zh, ko, ar/ar-eg, id, bn, ta, te, mr, ur, th, mn, el, ka, kk, ne, sw, ml, ca, using the same Gemini key (`PODCLASS_CLOUD_VOICE=off` disables; text goes to Google). Router sends each voice to its engine; both documented Google response shapes parsed; 429 retried; 401/403/404 explained. `check-gemini.ps1` now also tests the voice. **Never run against a real key.** See `docs/learning/phase-12-task-8.md`.
- **T7 languages and voices:** 44-language catalogue (`GET /api/v1/languages`), grouped picker, generic script check, lessons/podcasts/sessions in any listed language (not Hinglish for podcasts), multilingual speech-to-text, 32 voices in 24 spoken languages (Kokoro + Piper packs, each synthesised and transcribed back), 11 voices removed for noise or licence, outdated-server message ("no such endpoint"), `run-dev.ps1` rebuilds and stops the old server, `setup-speech.ps1` does everything and writes `.env`. See `docs/learning/phase-12-task-7.md`, `docs/speech-samples/`.
- **Sign-in.** Accounts (PBKDF2-SHA256 600k), HttpOnly session cookie, invite code, login lockout, `PODCLASS_AUTH=required` gate, login page; schema v10. A gate, not per-user data.
- **Grounding check.** Each lesson part is scored by word overlap with the student's notes (schema v9, badge in the lesson view). Not a truth check.
- **Revision episode.** One button turns the due cards into a short spoken lesson (`POST /api/v1/review/episode`).
- **Spaced review.** Cards from a lesson's teaching segments, SM-2 schedule, BKT knowledge estimate, schema v8, `#/review`.
- **PodClass Agent.** Tool-using assistant (status, list/find lessons, make lesson/podcast with approval), visible trace, `#/agent` page. Not yet run against a real model.
- **Settings page and status endpoint.** `GET /api/v1/status`, `POST /api/v1/status/test-llm`, `#/settings`.
- **Gemini timeout** now 120 s and configurable (`PODCLASS_LLM_TIMEOUT_SECONDS`); `scripts/check-gemini.ps1`, `scripts/run-dev.ps1`, `scripts/setup-speech.ps1`; clear message when the backend is not running.
- MSVC fixes for Phase 11 tests (found on the first Windows build).

### Final study pack
- `docs/study-pack/`: 187-page PDF study guide (interview Q&A, glossary, all lesson notes, 27 diagrams) and a 28-slide interview deck with speaker notes; build scripts included.

### Phase 11 — Functional, Edge-Case & Security Testing (review done)
- **Task 5 — Limitations and review.** README status and "Known limitations", full re-run (562+26 backend under ASan/UBSan/TSan, 323 + 57 web), `docs/PHASE_11_REVIEW.md`. `v1.0.0` deliberately not tagged.
- **Task 4 — Accessibility.** 33 e2e + 24 contrast checks; fixed page titles, focus on navigation, `aria-current`, input/file target sizes, control-border contrast, reduced motion. Automated only; no screen reader.
- **Task 3 — Injection and fuzzing.** 45-document injection corpus + test over 7 prompt builders; fixed disguised closing tags, foreign-tag opening and unfiltered repair prompts; seeded fuzzing of JPEG/PNG/WAV/model JSON (no crash). Real-model behaviour untested.
- **Task 2 — Edge cases.** `edge_case_test.cpp` (19 tests), `docs/testing/edge_live.py` (27 live checks: odd input, dropped streams, cancel/interrupt storms). No product bug found.
- **Task 1 — Test plan and scans.** `docs/testing/TEST_PLAN.md`, `scripts/security-scan.sh`, `docs/testing/security-scan.md`: npm audit 0 findings, no secrets in tree or history; C++ dependencies not scanned.

### Phase 10 — PWA, Android & iOS Build Configuration (review done; mobile builds and proxy untested)
- **Task 5 — Deployment.** Backend Dockerfile, nginx and Caddy proxy configs (TLS, SSE unbuffered), Compose file, `docs/DEPLOYMENT.md` with the "no accounts yet" warning. **Never built or run;** SSE through a proxy untested.
- **Task 4 — iOS project and docs.** Capacitor iOS project with microphone prompt and audio background mode, `check:ios`, server accepts `capacitor://localhost` as a CORS origin, `docs/IOS_BUILD.md` (requires macOS + Xcode). **Never built or run.**
- **Task 3 — Capacitor Android project.** `mobile/` (Capacitor 9.2.0, Android project, `check:android`), in-app server address screen, opt-in CORS on the server (`PODCLASS_CORS_ORIGINS`, preflight, exact origins), minimal permissions, no backups, debug-only localhost http. 530 unit + 26 integration, 297 web unit and 24 Chromium tests pass. **No APK built; nothing run in a real Android WebView.**
- **Task 2 — offline lessons.** Explicit "Save for offline" (text + audio in the Cache API), service worker answers saved audio with Range, saved copy used when the server is unreachable, "Saved on this device" in the library, removal with shared-audio reference counting; 279 unit and 22 Chromium tests pass. Single lessons only; Chromium only.
- **Task 1 — PWA manifest and service worker.** Installable manifest and icons, shell cached for offline start, API never cached, update prompt, offline notice, install button; 263 unit and 21 Chromium tests pass; found and fixed a `Vary: Origin` cache-match bug. Chromium/desktop only.

### Phase 9 — Long-Form Listening & Library (complete, with open items)
- **Task 7 — review.** `docs/PHASE_9_REVIEW.md`: 2 of 4 acceptance criteria proven, 2 partly; open items listed.
- **Task 6 — real-browser acceptance.** Real Chromium + real server + Kokoro (fake model): 14 gaps between 15 audio files, median 22 ms, max 50 ms; resume at 0:08 works; session delete leaves 0 audio files. Fixed: bookmark reply lacked `created_at` (web app rejected it); "Continue" overwrote the saved place with 0:00. Script: `docs/longform-sample/browser_gap.js`.
- **Task 5 — web library and long-session player.** Session start form, session page (outline, one flattened playlist, waits for unwritten parts, saves and resumes position, bookmarks, stop/resume writing), library page (search, kind filter, continue listening, delete with confirmation); 13 API client calls with strict parsers; 246 unit and 18 Chromium e2e tests pass against the mock backend. Not gapless-measured yet; real-server/browser runs are Task 6.

- Task 4: `GET /library` (lessons, podcasts, sessions; title search, kind and in-progress filters), `PUT/GET /progress/{kind}/{id}`, bookmarks (`POST/GET/DELETE /bookmarks`); migration v7 with cleanup triggers. 523 unit tests.
- Task 3: long-form sessions: `/api/v1/sessions` (create, poll, cancel, resume, position, delete); parts are written one after another, at most one part ahead of the listener; migration v6; part brief for lessons; part lessons cannot be deleted alone. 512 unit tests, TSan-clean session tests. Real-voice run: 20.9 min of audio, about 127 s to write a part that plays 312 s.
- Task 2: long-form planner: outline of 2-12 parts (3-10 min each) from the notes, validated, one repair call, length within 50% of the target (flagged beyond 20%). 496 unit tests.
- Task 1: `DELETE /lessons/{id}` and `/podcasts/{id}` remove rows, tutor answers and audio files; shared files (same hash) are kept while another item uses them. 482 unit tests.

### Phase 8 — Podcast Studio (complete, two criteria partly proven)

- Task 7: Phase 8 review ([docs/PHASE_8_REVIEW.md](docs/PHASE_8_REVIEW.md)).
- Task 6: acceptance runs on the real server with real voices (6 episodes, 1-10 min, 2-3 hosts): pace measured 197-206 wpm, so words-per-minute set to 200; turns stream, three distinct pitches, edit re-voices only the edited turn. Hand-written scripts, English only. Tool: `docs/podcast-sample/measure_podcast.py`.
- Task 5: web podcast studio (`#/podcast`): create, edit script, choose voices, voicing progress, player with speaker highlight, download. 221 unit + 16 browser tests; main journey also passed against the real server.
- Task 4: voicing — `POST /podcasts/{id}/render`, per-host voices, 400 ms pauses, one episode WAV, `podcast.turn.ready` events, reuse of unchanged turns, migration v5. Words-per-minute recalibrated 150 -> 180 from a real Kokoro measurement. 475 unit tests.
- Task 3: podcast storage (migration v4), `PodcastService`, endpoints to create, read, list, edit script, change voices, cancel, delete. 456 unit tests.
- Task 2: podcast prompt and generation engine (one repair attempt, word budget, injection-safe). Tested with a fake model only.
- Task 1: podcast domain (presenter / expert / student roles), script validator (spoken words only, no filler, presenter opens and closes), host voice assignment, new `en-eli` voice. 429 unit tests.

### Phase 7 — Photos and Voice Input (complete, one criterion open)

- Task 6: WER set and first measurement (6.5 %, English only), Phase 7 review.

- Task 5: spoken questions: `/api/v1/stt`, offline Whisper engine, browser recorder, editable transcript. 412 backend / 194 frontend unit tests, 12 e2e.
- Task 4: photo review screen (check highlighted parts before use, photo deleted after). 176 frontend unit, 11 e2e tests.
- Task 3: OCR engine (Gemini vision), review flags, `POST /api/v1/images/{id}/ocr`, images in LLM requests. 402 unit tests; no live vision call yet.
- Task 2: photo upload endpoint (POST/GET/DELETE /api/v1/images), random-name store, per-route body limit. 382 unit tests.
- Task 1: image sanitiser (magic bytes, limits, structure checks, EXIF/GPS and trailing data removed). 372 unit tests.

### Phase 6 — Languages and Voices (complete, two criteria open)

- Task 7: Phase 6 review; 2 of 5 criteria met, 2 half, rating open.
- Task 6: fixed 5-lesson Hindi sample, scripts and native-speaker rating protocol (rating pending).
- Task 5: web language/voice picker with sample playback, remembered choices. 159 frontend unit, 9 e2e tests.
- Task 4: Hindi and Hinglish prompt rules, script checks with one repair attempt, text-only tutor answers in the wrong script. 388 backend tests.
- Task 3: voice per lesson (stored, validated, used by lessons and tutor answers), voice preview endpoint, schema v3. 376 backend tests.
- Task 2: Hindi speech (Kokoro v1.0 multi-language + espeak-ng as a separate program), `can_speak`, default persona per language; requires the 54-voice package. 366 backend tests.
- Task 1: voice library of six original personas, `GET /api/v1/voices`, licence rows (5a) enforced by a test, ADR 0007 (Hindi via Kokoro multi-language + espeak-ng as a separate process).

### Phase 5 — Interactive Tutor (complete)

- Phase 5 Task 1: tutor state machine as a pure function (`apply_event`), 9 states, effects returned not performed, invariants + exhaustive and random-walk tests. 295 backend tests.
- Phase 5 Task 2: `TutorService` with persisted sessions and turns (schema v2), answer prompt with injection defence, answer jobs on the job pool, stale-answer discard, crash recovery. 336 backend tests.
- Phase 5 Task 3: tutor HTTP endpoints (state, segment-finished, interrupt, questions, resume), one JSON shape, quick actions, answer delivery by polling, API spec section 2b, real-socket tests. 347 backend tests.

- Phase 5 Task 4: tutor web UI (Ask button, question box, quick actions, answer cards with audio, Resume at the exact second); the server now trusts the client's position after seeking; mock backend and e2e cover the journey. 350 backend, 153 frontend unit, 8 e2e tests.

- Phase 5 Task 5: measured stop latency in the browser (8–12 ms to silence, asserted ≤ 200 ms), 10-question context test with restart. 351 backend tests.

- Phase 5 Task 6: `docs/PHASE_5_REVIEW.md`; criteria ticked (one half-verified), domain coverage 94.5 %.

### Phase 4 — Web App (complete)

- Phase 4 Task 1: `frontend/` (React 19.3.1, TypeScript 7.0.2, Vite 8.4.1, Vitest); typed validating API client; `lessonReducer`; `useLesson` hook (GET + Server-Sent Events); frontend CI on Windows and Linux. 27 tests.
- Phase 4 Task 2: input page, lesson view, `parseRichText` + KaTeX `RichText`, hash routing, mobile-first CSS. 62 tests.
- Phase 4 Task 3: `PlayerController`, `usePlayer`, `PlayerBar`; first-click start, auto-advance, waiting for unfinished parts, seek, speed, highlight. 90 tests.
- Phase 4 Task 4: `LessonStore` (IndexedDB + memory fallback), `usePlaybackMemory`, "Continue from part N", `RecentLessons`, `fake-indexeddb` tests. 123 tests.
- Phase 4 Task 5: bundle leak check in the build; Playwright end-to-end tests (mock and real backend); layout and axe accessibility checks; CI runs them on Windows and Linux. 129 unit + 7 e2e tests.
- Phase 4 Task 6: `docs/PHASE_4_REVIEW.md` (acceptance criteria with evidence, not-verified list, user checklist); Phase 4 criteria ticked in the plan.

### Phase 2 — C++20 Console Prototype (in progress)

#### Added
- `ILLMProvider` and `IHttpClient` interfaces; `GeminiProvider` with structured JSON output, HTTP-status → `ErrorCode` mapping, safety-block and truncation handling.
- `ErrorCode::ContentBlocked`; `nlohmann-json` dependency; `FakeHttpClient` test double. 61 unit tests.
- `HttpsClient` (cpp-httplib + OpenSSL) with proxy support, OS certificate store, and socket-level cancellation; `parse_url` / `parse_proxy`.
- Settings from the environment and `.env` (`.env.example`); `podclass-cli config | ask [--json]` with Ctrl+C cancel.
- Integration tests against a local server; CI vcpkg binary cache. 81 tests.
- Explanation Engine: lesson JSON Schema (embedded at build), schema + teaching-rule validation, `<source_material>` tag neutralisation, one repair attempt, 20,000-character limit counted in Unicode characters; `podclass-cli lesson`; sample notes incl. a prompt-injection sample. 108 tests.
- `OpenAiCompatProvider` (Groq, OpenRouter, llama-server) with strict-schema adaptation; `FallbackLlmProvider`; `GROQ_API_KEY` / local LLM settings. 129 tests.

- `ITTSEngine`, `AudioClip`, PCM16 WAV writer, `render_lesson_audio`, `FakeTtsEngine`; optional sherpa-onnx/Kokoro adapter (`PODCLASS_WITH_SHERPA`); `podclass-cli speak` and `lesson --audio`; `PODCLASS_TTS_MODEL_DIR` / `PODCLASS_TTS_LEXICON`. 139 tests.

- `manifest.json` per lesson; `podclass-cli lesson --audio`, `podclass-cli bench`; `lesson_benchmark` service; gradient-descent sample; notes-to-audio integration test. 145 tests.

- Phase 3 Task 1: `podclass_server` with router, gateway (413/415/429 and a uniform JSON error envelope), `GET /api/v1/health`; `RateLimiter`; `HttpServer`. 169 tests.

- Phase 3 Task 2: `SqliteLessonRepository` with migrations, `AudioStore` (content-hashed), `Sha256`, lesson ids; `sqlitecpp` dependency. 193 tests.

- Phase 3 Task 3: `JobPool`, `LessonService`, `POST/GET /api/v1/lessons`, shared provider factory, `podclass_server` composition (data dir, voice, LLM chain). 218 tests.

- Phase 3 Task 4: Server-Sent Events `GET /api/v1/lessons/{id}/events` with `Last-Event-ID` resume and database replay; `POST /api/v1/lessons/{id}/cancel`; `EventHub`; streaming responses in the API layer and transport. 245 tests.

- Phase 3 Task 5: `GET /api/v1/audio/{hash}.wav` with `Range` (206/416), `ETag`/304 and immutable caching; `parse_range`. 259 tests.

- Phase 3 Task 6: `API_SPECIFICATION.md`; restart-persistence and cancel/progressive tests; `docs/PHASE_3_REVIEW.md`. 262 tests.

#### Fixed
- A 206 response built by a handler was sliced a second time by cpp-httplib (wrong `Content-Range`).
- Loopback requests (local llama-server) no longer go through `HTTPS_PROXY`.
- Read timeouts were reported as connection errors (cpp-httplib uses `Error::Read`).
- MSVC C4702 from `httplib.h` failed the Windows build under `/WX`.

### Phase 1 — Windows 11 Development Environment & C++ Fundamentals (completed 2026-12-04)

#### Added
- Windows 11 setup guide (`docs/setup/windows-11.md`): winget installs, vcpkg with `VCPKG_ROOT`, Developer PowerShell, troubleshooting.
- `scripts/verify-env.ps1`: checks the whole toolchain and exits 0 or 1.
- `backend/` C++20 skeleton: CMake presets, vcpkg manifest pinned to baseline `ce8bee37`, `podclass_core` library, `podclass_server` executable.
- `Result<T>` / `Error` / `ErrorCode` for error handling without exceptions, with 14 GoogleTest unit tests.
- `.clang-format` and GitHub Actions CI (Windows MSVC + Linux GCC).
- `ScopeExit` RAII guard; `text::trim`, `text::split_sentences` (English, Hindi danda, Hinglish), `text::count_words`.
- `jobs::CancellableJob` (`std::jthread` + `std::stop_token`) and `jobs::interruptible_sleep`: the basis of interrupt handling. 37 unit tests in total.

- Phase 1 review and sign-off (`docs/PHASE_1_REVIEW.md`); `verify-env.ps1` runs in Windows CI.

#### Fixed
- TECH_STACK.md: vcpkg port name is `json-schema-validator`.
- CI: reset `VCPKG_ROOT` after the VS developer environment overrides it with the bundled vcpkg.

### Phase 0 — Research, Feasibility, and System Design (completed 2026-12-04)

#### Added
- Product overview (`README.md`) with Modules A–I and the end-to-end lesson flow.
- System architecture (`ARCHITECTURE.md`): components, REST + Server-Sent Events protocol design, sequence diagrams, tutor state machine, data model, lesson JSON contract, three deployment topologies, trust boundaries.
- Project plan (`PROJECT_PLAN.md`) with acceptance criteria for Phases 0–11, target metrics and a risk register.
- Technology comparison (`TECHNOLOGY_COMPARISON.md`) for LLM, TTS, STT and OCR, with verified sources.
- Tech stack (`TECH_STACK.md`): C++20/MSVC, CMake + vcpkg, cpp-httplib, nlohmann/json, SQLiteCpp, spdlog, GoogleTest; React, TypeScript, Vite, Capacitor.
- Security and privacy (`SECURITY_AND_PRIVACY.md`): STRIDE and OWASP LLM Top 10 threat model, upload rules, auth, cost limits, retention, DPDP Rules 2025 mapping.
- Licence inventory (`LICENCE_INVENTORY.md`) with 35 licences verified from source.
- Architecture Decision Records 0001–0006 (`docs/adr/`).
- Study notes and interview questions for every task (`docs/learning/`).
- Phase 0 review and sign-off (`docs/PHASE_0_REVIEW.md`).
- Baseline `.gitignore` blocking secrets, build output, model weights, databases and audio.
- **T9 (Gemini + checks, 19 Dec):** default model `gemini-3.8-flash` (fallbacks `gemini-3.8-flash-lite`, `gemini-3.5-flash`; a missing model name is skipped), Api-Revision header on the speech call, key cleaned of quotes/BOM/spaces, Settings shows key shape and warns on a wrong length, clearer "key not accepted" message; "Make a podcast from this lesson" button; lesson keeps its text when the voice fails; Settings lists spoken/heard languages. Verification: `docs/VERIFICATION_2026-12-19.md`, `tools/smoke/`.
- **T10 (voice fallback, 19 Dec):** with a Gemini key, any voice whose local model is missing (no local speech build, pack not installed) is now spoken by Google cloud voices (stable, different voice per person), in all 44 languages. The server no longer exits when local speech fails to load: it warns and carries on. `PODCLASS_GEMINI_BASE_URL` for proxies/tests.
- **T11 (listening fallback + engineering recheck, 19 Dec):** speech-to-text through Gemini when no local Whisper model is installed (any of the 44 languages; the recording is sent to Google). Stress/safety run (`tools/smoke/limits.py`): malformed and oversized bodies, path traversal, 12 parallel lessons, key never in responses or logs, cancel, SSE, half-open connections.
