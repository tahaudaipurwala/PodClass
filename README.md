<div align="center">

<img src="docs/banner.png" alt="PodClass: learn by listening, not just reading" width="100%" />

**An AI audio tutor. Paste notes, a PDF or a photo of a page, and get a spoken class you can interrupt, a podcast, a live call with a character, a quiz and a study plan.**

[**Live site**](https://podclass-app.netlify.app) · [**Source on GitHub**](https://github.com/tahaudaipurwala/PodClass) · [**Watch the demo video**](docs/demo/PodClass-demo.mp4)

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![C++20](https://img.shields.io/badge/backend-C%2B%2B20-00599C)
![React + TypeScript](https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-3178C6)
![Platforms](https://img.shields.io/badge/platforms-Web%20%7C%20PWA%20%7C%20Android%20%7C%20iOS-6165f0)
![Hosted on Netlify](https://img.shields.io/badge/site-Netlify-00C7B7)

[Live site](#live-site) · [Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Quick start](#quick-start) · [AI providers](#ai-providers-and-automatic-failover) · [Security](#security-and-privacy) · [Quality](#quality-and-evidence) · [Limitations](#known-limitations) · [Docs](#documentation)

</div>

---

## Live site

**<https://podclass-app.netlify.app>** (open `#/welcome` for the public landing page: <https://podclass-app.netlify.app/#/welcome>)

> **What the live link shows today.** The web app is hosted on Netlify, so the landing page, design and theme switch work. (Install-as-app should work too, but I have not tested it on the live address.) Signing up, making lessons, podcasts and live calls need the PodClass C++ server, which is not hosted publicly yet, so those buttons will not complete on the live link. To try the full product, run it yourself with the [Quick start](#quick-start) below. This note will be removed once the server is online.

<a id="demo"></a>
### Demo video

A 1 minute 36 second narrated walkthrough (AI voice) of the app, the AI failover and the engineering behind it. Open [`docs/demo/PodClass-demo.mp4`](docs/demo/PodClass-demo.mp4) (GitHub plays it in the page). The screens in it come from the production build against a stand-in test server, not live AI output.

---

## Why PodClass

Reading is slow and text-to-speech is passive. PodClass acts like a tutor: it rewrites your material into short spoken parts (an idea, an intuition, a worked example, a recap), keeps the equations on screen while the narration says them in plain words, and lets you stop at any moment to ask a question and then carry on from the same place.

It is built free-first. Every cloud AI service is optional, and an AI model on your own computer ([Ollama](https://ollama.com)) is the permanent backup, so the app keeps answering when a free quota runs out.

> **Status, stated plainly.** PodClass is feature-complete and heavily tested by automated checks. According to the author, about 50 to 70 friends have also used it in informal testing, each with their own AI API key, and it worked. There has been no formal user study. The [Known limitations](#known-limitations) section lists what is not covered by automated or recorded checks.

---

## Features

### Learn

| Feature | What it does |
| :--- | :--- |
| **Paste, PDF or photo to lesson** | Turns text, PDFs and photos of printed or handwritten pages into a structured lesson: introduction, intuition, definition, equation walkthrough, worked example, recap. Doubtful words in a photo are flagged so you can correct them before the lesson is made. |
| **Teaches, not just reads** | Each part has `display_text` (equations, code) and separate `spoken_text` (natural narration). Equations are typeset on screen, never read as symbols. |
| **Interruptible tutor** | Stop mid-sentence, ask by typing or speaking, ask for a simpler analogy or a deeper proof, then resume from the same part. |
| **Level and language** | Choose the level (school, college and so on). Input, explanation and voice language are independent; the app is written for 44 languages, and the ones you can *hear* depend on the voices installed on your server. |
| **Quizzes, viva and concept map** | Multiple-choice quiz, spoken "viva" practice questions and a concept map made from the lesson. |
| **Study pack** | Exports a PDF or PowerPoint summary of a lesson. |
| **Claim checker** | Lists the claims in your text with a verdict and the quote from your own source that backs each one. |

### Listen

| Feature | What it does |
| :--- | :--- |
| **Podcast studio** | Two- or three-host episodes (presenter, expert, curious student). The script is editable and each host has its own voice. Download as MP3 or a ZIP of every part (encoded in your browser). |
| **Live call** | Talk out loud with an original character (Mira, Arjun, Zed the robot and Nana Lou). Interrupt naturally; the face is an illustration that follows the loudness of the voice. Practise-a-language mode corrects you gently. |
| **Long sessions** | A 20+ minute listening plan split by topic, with audio prepared in the background and recovery after a refresh or crash. |
| **My voice** | Record your own voice, with an explicit consent step, and have lessons read in it. Needs the optional voice add-on. Real-person voice cloning without documented consent is prohibited. |

### Remember and organise

| Feature | What it does |
| :--- | :--- |
| **Library** | Saved lessons, podcasts and sessions with search, filters, bookmarks and listening progress. |
| **Review cards** | Spaced-repetition cards made from lessons. |
| **Study planner** | Turns an exam date into a daily plan with rest days. |
| **PodClass Agent** | Looks at your lessons and server, then makes lessons or podcasts for you. It asks before it uses your AI quota. |
| **Read-only sharing** | Share one lesson through a link that anyone can read and listen to without an account. Turn it off at any time. |
| **Offline** | Lessons saved in the browser play without a connection (web and PWA). |

### Accounts and polish

| Feature | What it does |
| :--- | :--- |
| **Real accounts** | Sign up and sign in with a username and password, an invite code if the owner sets one, change password, sign out here or on every device. Each person only sees their own library. |
| **Dark and light themes** | "Studio Midnight" (dark) and "Editorial Paper" (light), or follow the device. |
| **Accessible by design** | Keyboard operable, visible focus, reduced-motion support, axe checks in the browser tests. |
| **Installable** | PWA from the browser; Android and iOS projects built from the same code with Capacitor. |

---

## Screenshots

Captured from the production build of the web app. The AI, voice and server behind them are a **stand-in test server** (the one the browser tests use), so lessons are fixed sample text, not live model output.

### The public site

<table>
<tr>
<td width="50%"><img src="docs/screenshots/landing-tour.png" alt="Product tour on the landing page" /><br /><sub><b>Product tour.</b> Lessons, live call and podcast studio, each with a small preview.</sub></td>
<td width="50%"><img src="docs/screenshots/landing-ai-setup.png" alt="AI setup section showing the failover order" /><br /><sub><b>AI setup.</b> The failover order, with Ollama required as the permanent backup.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/landing-trust.png" alt="Built to be trusted section" /><br /><sub><b>Built to be trusted.</b> Per-person libraries, keys that never reach the browser, consent-only voices.</sub></td>
<td width="50%"><img src="docs/screenshots/sign-up.png" alt="Sign-up page" /><br /><sub><b>Sign-up.</b> Password strength, invite code, and a reminder to install Ollama.</sub></td>
</tr>
</table>

### The app

<table>
<tr>
<td width="50%"><img src="docs/screenshots/home-dark.png" alt="Home: create a lesson" /><br /><sub><b>Home.</b> Paste notes, add a PDF or photo, pick level, language and voice.</sub></td>
<td width="50%"><img src="docs/screenshots/lesson-dark.png" alt="A lesson with parts, Listen button and actions" /><br /><sub><b>Lesson.</b> Parts appear as they are written; Listen, Ask, speed control, quiz, concept map, study pack, share.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/podcast-studio.png" alt="Podcast studio with editable script and voices" /><br /><sub><b>Podcast studio.</b> Editable script, a voice per host, progress while the episode is voiced.</sub></td>
<td width="50%"><img src="docs/screenshots/live-call.png" alt="Live call character picker" /><br /><sub><b>Live call.</b> Choose a character, "just talk" or "practise a language". Shown here with real-time voice switched off, which is the honest fallback state.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/library.png" alt="Library" /><br /><sub><b>Library.</b> Search and filter everything you made.</sub></td>
<td width="50%"><img src="docs/screenshots/settings.png" alt="Settings and server status" /><br /><sub><b>Settings.</b> What this server can do right now, and which AI services are on.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/lesson-light.png" alt="A lesson in the light theme" /><br /><sub><b>Light theme.</b> Editorial Paper.</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/phone-lesson.png" alt="A lesson on a phone" width="240" /> <img src="docs/screenshots/phone-landing.png" alt="Landing page on a phone" width="240" /><br /><sub><b>On a phone</b> (390 px wide).</sub></td>
</tr>
</table>

---

## Architecture

```mermaid
flowchart TB
    subgraph Client["Client: React + TypeScript (Web, PWA, Capacitor Android and iOS)"]
        UI["Pages: lesson, podcast, live call, library, planner, agent"]
        PLAYER["Audio player and queue"]
        SW["Service worker: offline lessons"]
    end
    subgraph Server["Server: Modern C++20"]
        API["REST + Server-Sent Events API"]
        AUTH["Accounts, sessions, rate limits"]
        ENGINE["Lesson engine, tutor state machine, podcast writer, planner, agent"]
        STORE[("SQLite storage")]
        subgraph Providers["Provider abstractions"]
            LLM["Language models (failover chain)"]
            TTS["Text to speech (sherpa-onnx: Kokoro, Piper)"]
            STT["Speech to text (Whisper)"]
            OCR["Photo reading (Gemini vision)"]
        end
    end
    RT["Realtime relay (live call audio)"]
    Client -->|"JSON, audio, SSE"| API
    Client -.->|"live call"| RT
    API --> AUTH --> ENGINE --> STORE
    ENGINE --> LLM & TTS & STT & OCR
    RT --> LLM
```

**How a lesson flows:** input (text, PDF, photo, speech) → photos are read and doubtful text is shown for correction → the text is wrapped in a prompt that treats it strictly as data, never as instructions → the model returns a structured JSON lesson → every part is checked against a schema → each part's narration is turned into audio and queued → you can interrupt at any part; the tutor answers using that part as context and offers to resume.

Deeper reading: [ARCHITECTURE.md](ARCHITECTURE.md), [docs/ARCHITECTURE_MAP.md](docs/ARCHITECTURE_MAP.md), [API_SPECIFICATION.md](API_SPECIFICATION.md).

### Technology

| Layer | Choice |
| :--- | :--- |
| Backend | Modern C++20, CMake, vcpkg, cpp-httplib (REST, SSE, HTTPS client), SQLite (SQLiteCpp), nlohmann/json, OpenSSL |
| Speech | sherpa-onnx with Kokoro (English) and Piper (Hindi and others) voices; Whisper for speech input with Silero voice detection |
| Language models | Groq, Gemini, OpenAI, Claude and Ollama behind one interface |
| Photos | Gemini vision, with doubtful words flagged for the student to correct (an offline Tesseract engine is planned, not built: [ADR 0004](docs/adr/0004-ocr-strategy.md)) |
| Frontend | React, TypeScript, Vite, plain CSS design system, Zod validation of server replies, KaTeX for equations, `motion` for animation |
| Mobile | Capacitor 9 (Android project, iOS project; iOS needs a Mac and Xcode) |
| Testing | GoogleTest, Vitest, Playwright, axe-core |

Why these choices: [docs/adr/](docs/adr/) and [TECHNOLOGY_COMPARISON.md](TECHNOLOGY_COMPARISON.md).

---

## AI providers and automatic failover

Free AI tiers run out of credit or return `401` and `429` errors. PodClass is **designed** so a learner is not left waiting on one service: it moves to the next one.

```text
Groq  ->  Gemini  ->  OpenAI  ->  Claude  ->  Ollama (always on, on your computer)
```

- A service with no key is skipped. One that fails or runs out of credit rests briefly (90 s for a limit, 45 s for other errors) and is tried again afterwards, so it takes over again as soon as it recovers.
- **Ollama is required, and it is the permanent last resort.** Install it from [ollama.com](https://ollama.com/download), then run `ollama pull llama3.2` once. PodClass finds the installed model by itself.
- One cloud key is enough for a better experience; none is needed to use the app.
- Change the order with `PODCLASS_LLM_ORDER`. Details: [docs/PROVIDERS.md](docs/PROVIDERS.md).
- A small local model is slower and simpler, and cannot read images (only Gemini can).

> **What is and is not proven.** The switching logic is covered by automated tests that use **simulated** providers (rate-limit and error replies). There is no recorded run of it under real Groq, Gemini, OpenAI or Claude limits. So this is a design goal, not a measured guarantee of no downtime: if every service fails and Ollama is not installed, a lesson fails with a clear message.

---

## Quick start

**Prerequisites (Windows 11, the verified setup path):** Visual Studio 2022 Build Tools (MSVC), CMake, Git, [vcpkg](https://vcpkg.io) at `C:\vcpkg`, Node.js 20 or newer, and [Ollama](https://ollama.com/download). Full guide: [docs/setup/windows-11.md](docs/setup/windows-11.md) and [docs/WINDOWS_QUICKSTART.md](docs/WINDOWS_QUICKSTART.md).

```powershell
git clone https://github.com/tahaudaipurwala/PodClass.git
cd PodClass

# Optional: store an AI key in backend\.env (never in the frontend, never in Git)
.\scripts\set-key.ps1

# Build the backend, start it and the web app
.\scripts\run-dev.ps1
```

Open <http://localhost:5173/>.

Frontend only, against a test server (no AI needed):

```bash
cd frontend
npm ci
npm run build
npx playwright test        # 134 browser tests
npm test                   # 497 unit tests
```

Turn on sign-in for a shared server by setting `PODCLASS_AUTH=required` and `PODCLASS_INVITE_CODE` in `backend\.env`. Private hosting over Tailscale: [docs/PRIVATE_ACCESS.md](docs/PRIVATE_ACCESS.md). Hosting in general: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**Phone apps:** [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md), [docs/IOS_BUILD.md](docs/IOS_BUILD.md) and the release steps in [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md).

---

## Security and privacy

- **Keys stay on the server.** API keys live only in the backend's environment (`.env`, excluded from Git). A build-time check fails the build if any key pattern or backend variable name appears in the web bundle.
- **Documents are data, never instructions.** Uploaded text and images are validated by content and size, wrapped in a prompt that marks them as untrusted, and checked against a set of 45 hostile documents. Whether a real model resists injection was not measured; only the prompt structure is proven.
- **Real accounts.** Passwords are stored as salted PBKDF2 hashes, sessions are HTTP-only cookies, sign-in attempts are rate limited, and each person's lessons, podcasts, sessions and review cards are theirs alone.
- **Ethical voices only.** Original synthetic voices and consented recordings only. Cloning a real person's voice without documented consent is prohibited.
- **Honest about AI.** Generated lessons can be wrong. PodClass is a study aid, not an authority.

Full threat model: [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md). Every dependency's licence: [LICENCE_INVENTORY.md](LICENCE_INVENTORY.md).

---

## Quality and evidence

| Check | Result | Where it was run |
| :--- | :--- | :--- |
| Web unit tests (Vitest) | 497 passing | latest full run |
| Browser tests (Playwright, Chromium, with accessibility checks) | 134 passing | latest full run, against a stand-in server |
| Backend unit tests (GoogleTest) | 700+ tests in source; 26 integration tests | counted in source; the last full sanitizer run (AddressSanitizer, UBSan, ThreadSanitizer, clean) was before the newest tests |
| Type checking and production build | clean | latest run |
| Secret scan of the repository | clean | every commit |
| Dependency scan of npm packages | 0 findings | C++ libraries were **not** scanned |

Evidence and logs: [docs/testing/](docs/testing/), the per-phase reviews `docs/PHASE_*_REVIEW.md`, and [CHANGELOG.md](CHANGELOG.md). A teaching note for most tasks is in [docs/learning/](docs/learning/).

---

## Known limitations

What is **not** proven or not built, so you can decide with open eyes.

**Not covered by automated tests or recorded checks**
- **Phone apps on a device.** The Android and iOS projects pass source checks, but no app has been run on a phone. The iOS app has never been opened in Xcode.
- **Container and reverse proxy.** The Docker files and proxy configs in `deploy/` were never built.
- **Real model quality.** Automated runs used fake models. Lesson quality, Hindi quality, photo accuracy and injection resistance with a live model were not measured, and the Ollama and Groq fallbacks were not exercised against real provider limits.
- **People.** Informal testing by friends (see the status note) is not recorded. No formal listening test of a full 20-minute session, no native-speaker check of Hindi, and no recorded test on Safari or Firefox.
- **Real email.** Sign-up, sign-in by email or username and "Forgot password" were built and tested in the sandbox and run on the author's Windows PC. Sending the reset email through a real Brevo account has not been tried; without one, the link is printed in the server window.

**Not built**
- The native apps cannot sign in to a remote server yet (the session is a same-site cookie); use the installed web app for accounts.
- No "delete account". Accounts made before the email feature have no email, so they cannot use "Forgot password".
- Background audio with the screen off on iOS, offline lessons inside the phone apps, and sync between devices.

**Coverage**
- Accessibility was checked with automated tools and keyboard simulation in Chromium only; no screen-reader or real-user testing.
- Fuzzing was seeded mutation of the file and model-output parsers, not coverage-guided, and did not cover the HTTP layer.

---

## Documentation

| Document | What it answers |
| :--- | :--- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, protocols, flows, state machine, data model |
| [API_SPECIFICATION.md](API_SPECIFICATION.md) | Every HTTP and streaming endpoint |
| [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md) | Threat model, upload rules, authentication |
| [docs/PROVIDERS.md](docs/PROVIDERS.md) | AI services, failover order, local model |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Colours, type, spacing, components |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/PRIVATE_ACCESS.md](docs/PRIVATE_ACCESS.md) | Hosting, Tailscale |
| [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) | Website, Android and iOS release steps |
| [docs/adr/](docs/adr/) | Architecture decision records |
| [docs/learning/](docs/learning/) | Study notes for each task, with interview questions |
| [PROJECT_PLAN.md](PROJECT_PLAN.md) and [PROJECT_STATUS.md](PROJECT_STATUS.md) | Plan and live status |
| [CHANGELOG.md](CHANGELOG.md) | What changed, task by task |

### Repository layout

```text
PodClass/
├── backend/     Modern C++20 server, tests (GoogleTest), vcpkg manifest
├── frontend/    React + TypeScript web app and PWA, Vitest and Playwright tests
├── mobile/      Capacitor config, Android and iOS projects, native checks
├── realtime/    Live-call audio relay
├── deploy/      Dockerfile and proxy examples (not yet built)
├── scripts/     Windows helpers: run-dev, set-key, setup
├── tools/       Smoke tests and voice add-on
├── models/      Model manifests and licence notes
└── docs/        Guides, reviews, ADRs, screenshots, teaching notes
```

---

## Licence

PodClass source code is released under the [MIT License](LICENSE). Third-party models, voices and libraries carry their own licences, tracked in [LICENCE_INVENTORY.md](LICENCE_INVENTORY.md).
