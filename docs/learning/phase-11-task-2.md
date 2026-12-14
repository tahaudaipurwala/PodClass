# Phase 11, Task 2 — Edge-case tests

## 1. Concept
Tidy test data hides bugs. Real input has emoji, mixed scripts, broken bytes, enormous pastes, dropped connections and impatient taps. The goal is not "no error" but "a clear refusal or a sane result, never a crash, a 500, or a leak".

## 2. Architecture
Two layers: (a) unit tests of the pure text and validation code under ASan/UBSan; (b) a script that drives the real server over HTTP and raw sockets.

## 3. Workflow
write case → run → if it fails, decide whether the product or the test is wrong → keep the case forever.

## 4. Technology
GoogleTest, AddressSanitizer, Python `http.client` and `socket`.

## 5. Files
`backend/tests/unit/edge_case_test.cpp`, `docs/testing/edge_live.py`, `docs/testing/edge-cases-2026-12-14.md`.

## 6–7. Code explained
- Emoji built from escaped UTF-8 bytes (`\xF0\x9F\x98\x80`), so the test file itself is safe in any editor/compiler. A family emoji is two people joined by a zero-width joiner; a flag is two "regional indicator" letters. Splitting text must never cut inside them: it only cuts after `. ! ? ।`.
- `string_view` lesson again: `split_sentences(a + b)` gave views into a temporary and AddressSanitizer caught it in *my test*. Keep the text in a named variable.
- Raw sockets drop an SSE connection without a goodbye, like a phone losing signal; then the script reconnects with `Last-Event-ID`.

## 8. Run
`ctest`/`podclass_unit_tests --gtest_filter='Edge*'`; live: start the server with any model, then `python3 docs/testing/edge_live.py http://127.0.0.1:8080`.

## 9. Expected output
19 unit tests pass; the script ends with "all checks passed" and exit code 0.

## 10. Debug
A live check failing with 429: you hit the per-IP rate limit (5/s, burst 30); slow the script. Lessons stuck "generating": the model is not reachable.

## 11. Test
This task is tests. 549 backend unit tests pass in total.

## 12. Next
Task 3: prompt-injection set and upload fuzzing.

## 13. GitHub
Commit "Phase 11 task 2: edge-case tests".

## Honest limits
See the log: nothing here involved a real model, real voice, a browser, or Windows. No product bug was found, which says the covered inputs are handled, not that others are.
