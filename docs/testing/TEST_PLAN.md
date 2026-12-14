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
| Huge input | body-size limits in the gateway, document caps (8 files) | a 1 MB text through the real server |
| Mixed scripts (English + Hindi in one text) | language checks, Hindi voice tests | mixed-script text through chunking and the lesson validator |
| Emoji and other non-text symbols | **none found** | planned: text cleaning, chunking, TTS input, SSE, JSON round trip |
| Malformed LaTeX | spoken-math and prompt tests | planned: unbalanced braces, very long formulas |
| Network loss mid-stream | little (4 files) | planned: client closes the SSE connection; server must not leak the job; browser reconnect resumes with `Last-Event-ID` (web) |
| Provider outage / rate limit | fallback provider tests, retries | planned: both providers failing during a long session |
| Rapid repeated interrupts | cancel tests (30 files), player tests | planned: 20 interrupts in 2 s against the real server |

## 3. Security checks
| Check | Status |
| :--- | :--- |
| Dependency scan (npm) / secret scan | ✅ see `security-scan.md`; C++ libraries ❌ |
| Prompt-injection test set | ⚠️ some tests exist (5 files); no consolidated labelled set and no run against a real model (a fake model cannot show whether a real one obeys injected text). Planned: a set of ≥ 30 hostile documents, with the prompt-construction checks (untrusted text only in data position, never in the system prompt) automated and the real-model behaviour left "needs you" |
| Upload fuzzing | ⚠️ image sanitizer tests (magic bytes, corrupt); planned: random and truncated PNG/JPEG/PDF/WAV bodies must never crash (ASan) |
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
