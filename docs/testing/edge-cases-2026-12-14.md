# Edge-case run, 14 December 2026

**Unit tests** (`backend/tests/unit/edge_case_test.cpp`, 19 tests, ASan + UBSan): emoji (single, ZWJ family, flags, variation selector), mixed English/Hindi, invalid and truncated UTF-8, 2 MB of text without punctuation, 100,000 sentences, malformed LaTeX in display text, a 500,000-character segment, 100,000-deep nested JSON from a model, truncated/empty model output, invalid UTF-8 in an API response. Result: all pass. Backend total now 549 unit tests.

**Live run** (`docs/testing/edge_live.py` against the real `podclass_server`, Linux/GCC, no voice, **fake language model**): 27 checks, all pass.
| Area | What was checked |
| :--- | :--- |
| Input | emoji + Hindi + broken LaTeX notes → lesson completes; exactly 20,000 characters accepted, 20,001 (ASCII and accented) refused with 400; empty and whitespace-only refused; invalid UTF-8 body, 50,000-deep JSON, 3 MB body refused (no 5xx); emoji as language code refused |
| Dropped streams | client vanishes after two events → lesson still completes; reconnect with `Last-Event-ID` gets only later events and the terminal event; 8 streams dropped abruptly → a new stream is accepted (no leaked slots) |
| Storms | 10 cancels in a row → 202/409 only, lesson reaches a terminal state; 20 interrupts in 0.6 s → 200/429/409 only, state readable afterwards, resume works |
| Questions | emoji + Hindi question accepted (202) and stored exactly; 2,001-byte question refused |

**Bugs found:** none in the product. One bug in my own test (a view into a temporary string, caught by AddressSanitizer) and one fixture error (too few segments).

**Limits**
- The browser side (network loss in the player, reconnect banners, empty form submits) was **not** re-tested in this task; only the earlier Playwright tests cover it.
- A fake model returns fixed text, so *provider outage during a long session* was not run; fallback-provider unit tests cover the logic.
- The interrupt storm ran against a finished lesson without voice; interrupting during live audio generation was not repeated.
- Emoji reach the voice engine only as text; whether Kokoro/espeak read them sensibly (skip, or say "grinning face") was **not** tested. Hindi/emoji mixes through real TTS: untested.
- Linux only; no Windows run.
