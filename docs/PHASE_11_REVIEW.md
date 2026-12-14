# Phase 11 Review and Sign-off

- **Phase:** 11 — Functional, Edge-Case & Security Testing
- **Review date:** 14 December 2026
- **Result:** ⚠️ **Testing work done; release confidence is limited.** One of five criteria is fully met (limitations documented); three are partly met; `v1.0.0` is deliberately **not** tagged.

## 1. What Phase 11 produced
| Task | Deliverable | Notes |
| :--- | :--- | :--- |
| 1 | Test plan, repeatable security scan | [task-1](learning/phase-11-task-1.md), [TEST_PLAN](testing/TEST_PLAN.md), [security-scan](testing/security-scan.md) |
| 2 | Edge-case tests: 19 unit + 27 live checks | [task-2](learning/phase-11-task-2.md), [log](testing/edge-cases-2026-12-14.md) |
| 3 | 45-document injection corpus, 3 prompt-building gaps fixed, seeded fuzzing | [task-3](learning/phase-11-task-3.md), [log](testing/injection-and-fuzz-2026-12-14.md) |
| 4 | Accessibility pass: 4 gaps fixed, 33 e2e + 24 contrast checks | [task-4](learning/phase-11-task-4.md), [log](testing/accessibility.md) |
| 5 | README known limitations, full re-run, this review | [task-5](learning/phase-11-task-5.md) |

## 2. Full re-run on the final code (Linux, 14 Dec 2026)
| Suite | Result |
| :--- | :--- |
| Backend unit, AddressSanitizer + UBSan | 562 passed |
| Backend integration, same | 26 passed |
| Backend unit + integration, ThreadSanitizer | 562 + 26 passed, 0 sanitizer reports |
| Web unit (Vitest) | 323 passed |
| Web browser (Playwright, Chromium, mock backend) | 57 passed |
| Security scan script | npm 0 findings (2 packages sets), no secrets in tree or history |

Not re-run now: Windows MSVC build and tests (last green in CI before the repository move; recent CI unseen), the real-voice (Kokoro/Whisper) end-to-end runs from Phases 3, 6, 7, 9 (they passed when done; not repeated after the Phase 10–11 code changes, which touched prompts and the CORS/settings code, so a re-run is advisable), the long browser run of Phase 9.

## 3. Acceptance criteria
| Criterion | Result | Evidence and limit |
| :--- | :--- | :--- |
| All Phase 2–10 acceptance criteria re-run and passing | ⚠️ **partly** | Every automated suite passes. Criteria that need a real model, a human listener, a phone, a container runtime or Windows remain open exactly as listed in the Phase 6–10 reviews; they were not closed, and not re-measured. |
| Prompt-injection set: text cannot change system behaviour or leak the system prompt | ⚠️ **partly** | Proven: no hostile text can create or close a data block in any of 7 prompt builders; the system instruction contains no user text; output is schema-validated. **Not proven:** that a real model ignores such text or never reveals its instructions (needs a live model). |
| No high/critical findings open in dependency or secret scans | ⚠️ **partly** | npm (0) and secrets (none, including history): yes. C++ libraries: **not scanned** (database unreachable). |
| Known limitations documented in README | ✅ | README "Known limitations" section, updated status and phase table. |
| `v1.0.0` tagged with `CHANGELOG.md` | ❌ **not done on purpose** | A 1.0.0 tag tells users it is release-ready. With no accounts, no phone app run, no real-model evaluation and no container run, that would overclaim. Your decision; suggested tag: `v0.9.0` (or `v1.0.0-rc.1`) after you run the items in §4. |

## 4. What decides "ready" (needs you)
1. Run `docs/ANDROID_BUILD.md` on Windows and report; run `npm run check:android` on the APK.
2. Provide a Gemini key for: live lesson quality, Hindi, OCR on a printed page, and an injection run with the 45 documents against the real model (a small script is needed; I can write it).
3. Listen to the voices; a Hindi speaker to review Hindi output.
4. Deploy once behind a proxy (or allow the nginx/Caddy test here) and check streaming.
5. Decide about accounts (needed before any public/hosted use).
6. Check GitHub Actions on the new repository location; decide the tags (v0.2.0–v0.4.0 and the release tag) and Gate G2.

## 5. Bugs found in Phase 11
Prompt construction: disguised closing tags, foreign tags and unfiltered repair prompts (fixed). Accessibility: static page titles, focus left on the nav link, no `aria-current`, 21 px inputs, 1.3:1 control borders (fixed). Edge cases and fuzzing: no product bug.
