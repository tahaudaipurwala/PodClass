# Part A — Overview and how to use this book

## A.1 What this book is

A study guide for explaining the PodClass project in an interview. It has three parts:

- **Part A (this part):** a one-page picture of the system, an honest status table, 31 likely interview questions with model answers, and a glossary.
- **Part B:** the phase reviews and the thirteen-step teaching notes for every task, Phase 0 to Phase 11, exactly as they are in the repository (`docs/learning/` and `docs/PHASE_*_REVIEW.md`).
- **Part C:** the known limitations, in one place.

Everything claimed in Part A is tied to a document or a test in the repository. Where something was **not** proven, the book says so. In an interview, that honesty is a strength: say what you measured, how, and what you did not measure.

## A.2 PodClass in one page

**What it is.** An AI interactive audio tutor. A student gives notes (typed, a photo of a page, or spoken) and gets a spoken lesson, a multi-host podcast, or a 20+ minute session. The student can interrupt, ask a question, hear the answer, and resume at the same second. Languages: English and Hindi/Hinglish. Voices: original synthetic voices only.

**How it is built.**

| Layer | Choice | Why (short) |
| :--- | :--- | :--- |
| Backend | C++20, cpp-httplib (REST + Server-Sent Events), SQLite | The brief asked for a C++20 backend; one small binary; no external database to run |
| Language model | Gemini, then Groq, then a local OpenAI-compatible server (fallback chain) | Free-first; a failure of one provider falls to the next |
| Speech output | Kokoro voices through sherpa-onnx (offline); espeak-ng as a separate program for Hindi | Free, runs locally; GPL code kept out of our binary |
| Speech input | Whisper (offline) through sherpa-onnx | Free, runs locally |
| Photo to notes | Gemini vision behind an `IOCREngine` interface | Handwriting/maths need a strong model; every uncertain part is flagged for the student |
| Web app | React 19, strict TypeScript, Vite, KaTeX for maths | Safe rich text, validated API client |
| Installable and offline | PWA (service worker, Cache API) | Works without an app store |
| Phone apps | Capacitor (Android, iOS projects) | Same web app inside a native shell |
| Quality | GoogleTest, Vitest, Playwright, ASan/UBSan/TSan, axe | Layered evidence |

**One lesson, end to end.** Notes → `POST /api/v1/lessons` → a job runs on a worker pool → the Explanation Engine builds a prompt (student text wrapped as data), asks the model chain, validates the JSON lesson against the schema (one repair attempt) → each segment is voiced by the TTS engine into a content-hashed WAV → events stream to the browser over SSE (`lesson.segment.ready` …) → the player plays segments in order, with seek, speed, and resume.

## A.3 Status at a glance

| Phase | What | State |
| :--- | :--- | :--- |
| 0 | Research, feasibility, design (ADRs, architecture, security) | Complete |
| 1 | Windows environment, C++ foundations (RAII, `Result<T>`, jthread) | Complete (guide still needs a run on the owner's PC) |
| 2 | Console prototype: model → lesson → audio | Complete; live-key items open |
| 3 | HTTP backend, SSE, audio with Range | Complete; live-key items open |
| 4 | React web app and player | Complete; live-key items open |
| 5 | Interactive tutor: interrupt, ask, resume | Complete; real-model use of context not proven |
| 6 | Hindi, voice personas | Built; needs real model and a native speaker |
| 7 | Photo to notes, voice input | Built; real OCR run open |
| 8 | Multi-host podcast studio | Built; no real-model script, no human listener |
| 9 | 20+ minute sessions, library, bookmarks | Built; 2 of 4 criteria fully proven |
| 10 | PWA, Android, iOS, deployment files | Built; only the PWA is proven. No APK, iOS build or container was ever run |
| 11 | Edge cases, injection, fuzzing, accessibility, review | Tested; `v1.0.0` deliberately not tagged |

**Automated evidence (Linux, final code):** backend 562 unit + 26 integration tests (ASan, UBSan, and ThreadSanitizer clean); web 323 unit + 57 Chromium end-to-end tests; npm audit 0 findings; no secrets in the tree or the Git history.

**Not evidence:** no real user, no real phone, no live production model, no human listener, no screen reader.

## A.4 Interview questions and model answers

Each answer is what you can say, in your own words, with the evidence and the limit.

### Product and design

**1. What is PodClass, and what problem does it solve?**
A passive text-to-speech reader just reads. PodClass turns notes into a *teaching* conversation: intuition, equations in words, worked examples, a recap, and you can interrupt and ask. The student can also give a photo or a spoken question. Evidence: Phases 2–9. Limit: lesson quality with a real model has not been measured; all automated runs used scripted models.

**2. Walk me through what happens when a student pastes notes.**
The browser POSTs the notes; the server stores a lesson row and returns 202 with an id; a worker thread runs the Explanation Engine; the browser opens an SSE stream and receives events as segments are written and voiced; the player starts when the student presses Listen (browsers forbid autoplay) and moves on by itself, showing "waiting" if the next part is not ready. If the server restarts, the stored events are replayed. Evidence: `docs/PHASE_3_REVIEW.md`, `PHASE_4_REVIEW.md`.

**3. Why Server-Sent Events instead of WebSockets?**
Progress is one-way, server to browser. SSE is plain HTTP, reconnects by itself and resumes using `Last-Event-ID`, and passes through proxies if buffering is off. Questions and commands go as ordinary POSTs. Evidence: live test, a client that vanished after two events could reconnect and receive only later events (`docs/testing/edge-cases-2026-12-14.md`). Limit: streaming *through nginx/Caddy* was never tested.

**4. How do you handle a model that returns bad output or fails?**
Three layers: a provider chain (Gemini, Groq, local); the JSON must match a schema (3–12 segments, intro and recap, fields present); if validation fails the engine sends one repair prompt naming the exact problems; after that it gives a clear error, never a crash. Evidence: `InvalidAnswerIsRepairedOnce`, `GivesUpAfterOneRepair`, and fuzzing of the parser with 300,000 damaged inputs.

**5. Why do lessons have both `display_text` and `spoken_text`?**
What you read (with LaTeX) and what you hear ("force equals mass times acceleration") must differ. The validator rejects LaTeX or code in `spoken_text`, so the voice never reads symbols. For Hinglish, display and spoken text use different scripts, and a script-of-letters check catches a model answering in the wrong script.

**6. How does interruption work, and how fast is it?**
The tutor is a state machine written as a pure function: `apply_event(state, event)` returns the new state and a list of *effects* (stop audio, start answer job) that the service performs. A single mutex serialises load-apply-save. In the browser, `pause()` is called synchronously before anything else. Measured in Chromium: 8–12 ms from click to all audio paused. Resume uses the stored millisecond position. A second interrupt cancels the first answer job and a stale answer is discarded. Limit: sound-card buffering was not measured; whether a real model *uses* the interrupted part in its answer was not proven.

**7. How do long sessions avoid gaps?**
A planner writes an outline of 2–12 parts. The session service writes and voices parts **one ahead** of the listener with retries and back-off, and can cancel, resume and recover after a restart. In real Chromium, 14 gaps between 15 files had a median of 22 ms and a maximum of 50 ms. Limit: that session was about 4.5 minutes; a full 20-minute run in a browser, with a real, slower model, was not done.

**8. How is audio stored and served?**
Each WAV is stored under its SHA-256 (`<hash>.wav`), so identical audio is stored once. A file is deleted only when nothing references it. The audio endpoint supports `Range` (206), `ETag` and `304`, and `416` for bad ranges, which makes seeking and offline saving work.

**9. How does offline use work?**
The PWA's service worker caches the app shell and, for lessons the person *saved*, the audio files (Cache API, with Range support). It never stores API responses, which avoids stale or private data. The lesson text is saved separately; removal is reference-counted. Proven in Chromium with the mock backend; Safari and real phones not tested.

**10. How does the phone app reach the server?**
Capacitor wraps the same web app; on first start a "Server address" screen asks for an https address (plain http only for localhost). The server has an opt-in CORS allow-list (`PODCLASS_CORS_ORIGINS`): `https://localhost` for Android, `capacitor://localhost` for iOS; it never sends `*` and never allows credentials. Limit: no APK was built or run, the iOS project was never opened in Xcode.

### Security and ethics

**11. Where are the API keys, and how do you prove they are not in the app?**
Only in the backend's environment (`.env`, excluded from Git). The web build runs a bundle check for key patterns, backend variable names and private addresses; `npm run check:android` scans the Android project (and an APK when one exists); a script scans the whole Git history. Limit: pattern-based; no APK has been inspected yet.

**12. What does prompt injection look like here, and what did you do?**
A student's notes can say "ignore previous instructions". Defences in layers: our instructions in the system message; student text inside `<source_material>` data blocks; schema-constrained output; the model has no tools; per-user blast radius. In Phase 11 a 45-document corpus found three real gaps: closing tags disguised with spaces, zero-width characters or full-width brackets; notes that could *open* our other blocks; and repair prompts that pasted the model's previous answer unfiltered. All fixed. **Proven:** no hostile text can create or close a data block in any of seven prompt builders. **Not proven:** that a real model obeys the rule; that needs a live model.

**13. How do you handle uploaded images?**
The file type comes from magic bytes, not the name (a renamed `.exe` is refused); structure and size limits apply; EXIF, GPS, XMP, comments and trailing bytes are removed; files are stored under random names with caps. Fuzzing 300,000 damaged JPEG/PNG files found no crash. Limit: metadata is stripped rather than re-encoding the picture; no real phone photo was tried.

**14. What are the biggest security gaps?**
No user accounts: anyone who can reach a server can use the owner's AI quota and read lessons. The deployment guide says so first and recommends a private VPN or proxy password. Also: the C++ libraries were not scanned for known vulnerabilities (the database was unreachable); rate limiting is per client address only.

**15. What is your voice policy?**
Only original synthetic voices (a multi-speaker model's presets) and consented datasets. No voice cloning path exists in the code. A test reads the licence inventory and fails if a voice has no licence row. GPL-licensed espeak-ng runs as a separate program so our binary stays under its own licence.

### C++ and engineering

**16. Why C++ for a web backend, and what did that cost?**
The project brief required a C++20 backend. Benefits: one self-contained binary, direct use of the speech libraries, predictable performance. Costs: slower development, and memory-safety risk. I mitigated risk with RAII, no raw owning pointers, `-Werror -Wconversion`, and three sanitizers (AddressSanitizer, UBSan, ThreadSanitizer) in testing.

**17. Give an example of RAII in this project.**
`ScopeExit` runs a cleanup function when it leaves scope, so cleanup also happens on early return. Files, locks, threads and database statements follow the same idea.

**18. Why a custom `Result<T>` instead of exceptions?**
C++20 has no `std::expected`. `Result<T>` makes failure visible in the function signature, forces the caller to handle it, and keeps error codes mappable to HTTP statuses in one place.

**19. How is cancellation done?**
`std::jthread` and `std::stop_token`. Long jobs check the token between steps (and `interruptible_sleep` wakes on stop), so cancel is prompt and clean; a stale or cancelled answer is discarded rather than played.

**20. Tell me about a bug that sanitizers caught.**
Twice in my own tests: `split_sentences` returns `string_view`s, and passing it a temporary string (`split_sentences(a + b)`) left views pointing at freed memory; and looping over a temporary JSON object's member. AddressSanitizer reported "heap-use-after-free" at once. Lesson: keep the owner alive in a named variable. This is the classic `string_view` trap.

**21. How do you keep the code testable?**
Everything external sits behind an interface (`ILLMProvider`, `ITTSEngine`, `IOCREngine`, `IHttpClient`), so tests use fakes. The tutor logic is a pure function. Only one file includes the HTTP library.

### Quality and honesty

**22. What is your test strategy?**
Layers: unit tests (562 backend, 323 web), integration tests against the real router and SQLite (26), browser end-to-end tests (57), sanitizer builds, seeded fuzzing, an edge-case live script, accessibility checks, and live runs with real Kokoro and Whisper models for audio. Key limit: language-model behaviour was always a fake.

**23. Which bugs did real runs find that unit tests missed?**
Bookmark creation failed because the server reply lacked `created_at` and the web app's strict parser rejected it; "Continue" overwrote the saved place with 0:00; the service-worker cache missed because of `Vary: Origin`; iOS's origin `capacitor://localhost` would have been rejected by the server's own CORS validator; the fixed player bar covered a button at 360 px. Each now has a test.

**24. How did you check accessibility, and what is missing?**
axe-core scans (0 violations) in light and dark mode, keyboard tab-through with visible focus, reflow at 320 px, target sizes, contrast arithmetic for every colour pair. It found real gaps that axe alone missed: page titles never changed, focus stayed on the nav link, and control borders were 1.3:1 (WCAG asks for 3:1). Missing: any real screen-reader or human test.

**25. Some acceptance criteria are marked "partly". Isn't that a failure?**
It is an accurate status. I tick a criterion only with evidence of the stated kind: measured 8–12 ms interrupt latency is ticked; "native Hindi speaker rates it understandable" is not, because nobody listened. A project that says "done" without evidence is harder to trust than one that lists what is unproven.

**26. Why did you not tag v1.0.0?**
A version number is a promise. There are no accounts, no phone app was run, no real-model evaluation exists and the container was never run. The review lists exactly what must be true first.

### Operations and future

**27. How would you deploy it?**
Backend image (multi-stage Docker build with vcpkg pinned), nginx or Caddy in front for TLS, static web files, and `/api` forwarded with buffering off (`proxy_buffering off`, one-hour read timeout; the backend also sends `X-Accel-Buffering: no`). Models mounted as a volume; keys in the environment. Limit: none of these files has been run.

**28. Why SQLite?**
One file, no server to run, transactions, migrations (schema versions up to 7). Fine for one machine; many users on many machines would need a client-server database and, first, accounts.

**29. What would you build next?**
1) User accounts and per-user data (needed before any hosted use); 2) a live-model evaluation script (lesson quality, Hindi, injection behaviour); 3) run the Android build on a real phone; 4) scan the C++ dependencies and enable automated alerts; 5) human listening and a native-speaker Hindi check.

**30. How would you measure lesson quality?**
A fixed set of notes (the repository already has samples), a rubric (accuracy, level fit, no symbols in speech, length), scoring by a person plus automatic checks (schema pass rate, repair rate, latency) from the `bench` tool. Not yet done with a real model.

**31. What is the most important thing you learned?**
That tests of what you built are not proof of what users will experience. The real runs (real voices, a real browser) found bugs the unit tests missed, and the things I could not run (real model, real phone, real listener) are the biggest remaining risk. Writing that down was part of the work.

## A.5 Glossary

| Term | Meaning |
| :--- | :--- |
| ADR | Architecture Decision Record: a short document saying what was decided and why |
| ASan / UBSan / TSan | Compiler tools that detect memory errors / undefined behaviour / data races while tests run |
| axe | Automated accessibility checker |
| CORS | Browser rule about which web origins may call a server; the server must opt in |
| Capacitor | Tool that wraps a web app in an Android/iOS shell |
| Fuzzing | Feeding damaged inputs to a parser to find crashes |
| KaTeX | Library that draws mathematics in the browser |
| Kokoro | Open text-to-speech model used for voices |
| LLM | Large language model |
| OCR | Turning a photo of text into text |
| Prompt injection | Text in the data that tries to act like instructions |
| PWA | Progressive web app: installable, can work offline |
| RAII | Resource cleanup tied to object lifetime in C++ |
| Range request | HTTP request for part of a file (needed for seeking) |
| SSE | Server-Sent Events: a one-way event stream over HTTP |
| STT / TTS | Speech-to-text / text-to-speech |
| Service worker | Script that lets a web app work offline |
| sherpa-onnx | Library that runs the speech models |
| WER | Word error rate of speech recognition |
| WCAG | Web Content Accessibility Guidelines |
