# PodClass Test Plan (Phase 11)

Evidence status uses only: ✅ proven by a run recorded in the phase review; ⚠️ partly; ❌ not done. "Needs you" means it needs a person, a key, a phone or a platform the sandbox lacks.

## 1. Re-running all acceptance criteria (Phase 2–10)
Automated suites (run on every change): backend 530 unit + 26 integration (ASan/UBSan, selected tests under TSan); frontend 299 unit + 24 Chromium end-to-end. Criteria needing more than these are listed per phase review under "Open items"; the shared blockers are:
| Blocker | Affects | Who |
| :--- | :--- | :--- |
| Real language model (Gemini key) | Phases 2, 4, 5, 8, 9 quality claims | You |
| Human listening, Hindi native-speaker check | Phases 3, 7 | You |
| Real phone, Windows build, Safari/Firefox | Phases 5, 9, 10 | You |
| Container runtime / reverse proxy | Phase 10 | Retry here if you allow the nginx install |
| CI results for recent commits | all | You (repository moved to `tahaudaipurwala/PodClass`) |

## 2. Edge-case matrix
"Existing" = a test already covers it (search of the test tree, not a claim of completeness). Gap rows are the work for Task 2.
| Edge case | Existing coverage | Gap / planned |
| :--- | :--- | :--- |
| Empty input | many validators and routes (45 backend test files mention it) | web forms: empty submit (check) |
| Huge input | ✅ limits proven live (Task 2) | |
| Mixed scripts | ✅ unit + live (Task 2) | real TTS on mixed text: untested |
| Emoji and other non-text symbols | ✅ unit + live (Task 2) | what the *voice* does with emoji: untested |
| Malformed LaTeX | ✅ unit + live (Task 2) | rendering in the browser (KaTeX): not re-tested |
| Network loss mid-stream | ✅ server side (live, Task 2); web player: earlier e2e only | |
| Provider outage / rate limit | fallback provider tests, retries | planned: both providers failing during a long session |
| Rapid repeated interrupts | ✅ live storm (Task 2), finished lesson, no voice | during live audio: untested |

## 3. Security checks
| Check | Status |
| :--- | :--- |
| Dependency scan (npm) / secret scan | ✅ see `security-scan.md`; C++ libraries ❌ |
| Prompt-injection test set | ⚠️ **structure proven, behaviour not**: 45 labelled hostile documents (`injection-corpus.json`), automated check that none can create or close a data block in any of 7 prompt builders (3 real gaps found and fixed). **Not tested:** whether a real model obeys injected text, leaks its system prompt, or changes the schema: needs your Gemini key (`docs/testing/injection_live.py` is not written yet) |
| Upload fuzzing | ✅ for JPEG, PNG, speech WAV and model-output JSON: 4,000 seeded mutations per run, 300,000 per target in a long run, under ASan/UBSan, no crash. **Not covered:** PDF/document upload (no such endpoint exists), the HTTP/multipart layer, coverage-guided fuzzing (libFuzzer/AFL), decoders in the third-party speech engine |
| Rate-limit tests | ✅ unit tests (`rate_limiter_test`, gateway); real-server burst: planned |
| Authentication | ❌ not built (see `PHASE_10_REVIEW.md` item 3) |

## 4. Accessibility pass
Automated axe scans (zero violations) cover the main pages at 360 px. **Not done:** keyboard-only walkthrough record, real screen-reader (NVDA/VoiceOver/TalkBack) test, contrast check of the PWA install bar and server page.

## 5. Task order
1. **Task 1 (this one):** plan, security scan script and log.
2. Task 2: edge-case tests (emoji, mixed script, LaTeX, huge input, SSE drop, interrupt storm).
3. Task 3: prompt-injection set and upload fuzzing.
4. Task 4: accessibility pass.
5. Task 5: README known-limitations section, full re-run, Phase 11 review. `v1.0.0` only if you decide the open items are acceptable.
