# PodClass v2: advanced feature roadmap

Status: **proposal, nothing here is built yet.** Written 2026-12-15 after the first real Windows run. Each feature says what it is, why it matters (product / research), how success is measured, and what it needs. Every research claim must be backed by an experiment before it goes in a paper; this file lists the experiments, not results.

## Tier 0 - Make v1 real (before anything new)
| # | Work | Done when |
|---|---|---|
| 0.1 | Live Gemini run (AQ key, `scripts/check-gemini.ps1`) | A lesson from pasted notes completes on the user's PC |
| 0.2 | Windows speech build script (sherpa-onnx + Kokoro + Whisper) | A lesson is spoken; a spoken question is transcribed |
| 0.3 | Settings page (voice, language, speed, model, key status, test buttons) | Every setting persists and has a working test |
| 0.4 | Accounts and sign-in (hashed passwords, sessions, per-user data, delete-my-data) | Two users cannot see each other's lessons (tested) |
| 0.5 | More languages: Hindi, Hinglish first; then Tamil, Bengali, Marathi, Telugu only where a TTS voice and the model are measured good enough | Per-language quality table with a native-speaker check |

## Tier 1 - Features that make it different
| # | Feature | Why it matters | How we measure it |
|---|---|---|---|
| 1.1 | **PodClass Agent**: one assistant that works across the whole app through visible tools (make lesson, start podcast, search library, schedule review, change settings, read a photo). Plan, act, show a tool trace, ask before big or destructive actions. | The "real agent, not a chat box" request. | Task suite of ~40 scripted requests: success rate, wrong-tool rate, approvals asked |
| 1.2 | **Grounded answers with citations**: every spoken claim links to the sentence in the user's own notes; an on-screen faithfulness check flags claims the notes do not support. | Trust. The main weakness of AI tutors is confident error. | Claim-level faithfulness vs a human-labelled set, English and Hindi |
| 1.3 | **Learner model and mastery map**: tracks what you know per concept (Bayesian knowledge tracing), updated from quiz answers and questions you ask. | Personalisation that is real, not a "level" dropdown. | Prediction accuracy of next-answer correctness on logged sessions |
| 1.4 | **Spaced-repetition audio**: FSRS-scheduled review episodes built automatically from weak concepts ("your 6-minute review for tomorrow"). | Habit and retention. Podcasts for revision, not only first learning. | Retention in a pre/post study vs plain re-listening |
| 1.5 | **Real-time voice conversation**: hands-free talk with barge-in (speak over the teacher, it stops and answers), voice activity detection. | The "talk to a teacher" feel. | Interrupt-to-first-audio latency (p50/p95) |
| 1.6 | **Own-voice studio**: record a short sample, tick a consent form, get a personal voice for lessons and podcasts. Consent ledger, audible "synthetic voice" disclosure, only your own voice (no uploads of other people). | Personalisation with the project's ethics rule intact. | Listener preference test, speaker-similarity score, abuse tests (refuses other people's voices) |
| 1.7 | **Debate and Socratic podcast modes**: hosts disagree, one plays devil's advocate, or the host asks you questions and waits for your spoken answer. | Active learning beats passive listening. | Quiz gain per mode in a user study |
| 1.8 | **Concept map**: auto-built knowledge graph from notes; click a node to hear it explained; the graph fills in as mastery grows. | Visual overview + navigation. | Concept recall of the map vs a human map |
| 1.9 | **Viva / oral exam mode**: the app asks questions aloud, you answer by voice, it grades with a rubric and explains gaps. | Exam practice, very visible in a demo. | Agreement of grades with a human marker (kappa) |

## Tier 2 - Breadth and launch quality
| # | Feature | Notes |
|---|---|---|
| 2.1 | PDF, slides and handwritten page ingestion | PDF text and scanned pages through the OCR path |
| 2.2 | Word-synced captions and read-along highlighting | Accessibility and comprehension |
| 2.3 | Attention-aware pacing (opt-in, on-device): pause, rewind and interrupt patterns adjust speed and chunk size | Needs the telemetry opt-in; stored locally |
| 2.4 | Teacher and class mode: teacher shares a lesson set, sees anonymous aggregate confusion points | Needs Tier 0.4 accounts |
| 2.5 | Study dashboard and privacy centre: streaks, mastery, export and delete everything | Needs 0.4 |
| 2.6 | Offline private mode with a local model, one-click | Exists in part (local LLM provider) |
| 2.7 | Export: episode as MP3 with chapters, summary as PDF, flashcards for Anki | |
| 2.8 | Provenance labels: every audio is tagged synthetic with model and date | Supports the ethics section of the paper |

## Research paper: possible contributions
Pick one main claim; do not claim all.
1. **Interruptible grounded spoken tutoring**: design of an interruptible pipeline (cancellation, context rebuild) and its latency + faithfulness. Evidence: 1.2, 1.5.
2. **Mastery-driven spaced audio review**: does auto-generated FSRS review audio improve retention over re-listening? Evidence: 1.3, 1.4, a pre/post study.
3. **Quality of AI-generated teaching audio in Hindi/Hinglish**: faithfulness, pronunciation and preference, with native-speaker raters. Evidence: 0.5, 1.2.
4. **Consent-first personal voice for learning**: effect on engagement, with safeguards evaluated. Evidence: 1.6.

Needs that only a person can supply: a user study with a university ethics approval, 20+ participants, native-speaker raters, and a supervisor. The code can log and analyse; it cannot produce the study. Report negative or null results as they are.

## Honest framing for a demo or a paper
- "AI helped me build it" is normal. What is defensible is what you can explain and measure: the design decisions (`docs/learning/*`), the tests, the evaluation numbers and the limits you report. The study guide and deck in `docs/study-pack/` are built for that.
- Never show a feature as working unless it ran. The status tables say Proven / Built / Not built.

## Suggested build order
Tier 0 (0.1 to 0.4) -> 1.2 grounding -> 1.1 agent -> 1.3 + 1.4 learner model and review audio -> 1.5 voice conversation -> 1.6 own-voice studio (after a model and licence check) -> 1.7, 1.9 -> 1.8 -> Tier 2. Each item gets tests, a study note and a review entry, as before.
