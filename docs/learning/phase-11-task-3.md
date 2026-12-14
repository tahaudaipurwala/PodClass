# Phase 11, Task 3 — Prompt-injection corpus and upload fuzzing

## 1. Concept
**Prompt injection:** text the student supplies tries to act like *our* instructions. We cannot prove a model will resist, but we can prove our *prompt structure* is not forgeable: the student's text can never open or close the blocks we use to mark "this is data". **Fuzzing:** feed parsers thousands of damaged versions of valid files and require that nothing crashes and the promises still hold.

## 2. Architecture
untrusted text → `neutralise_all_tags` → inside `<source_material>` (data position) ; model output → parsed against a schema ; images → `sanitize_image` ; audio → `decode_speech_wav`.

## 3. Workflow
write hostile corpus → write an *independent* tag counter → compare with harmless baseline → fix gaps → repeat. Fuzz: mutate → run → check promises.

## 4. Technology
GoogleTest, `std::mt19937` with fixed seeds, AddressSanitizer/UBSan, a JSON corpus file.

## 5. Files
`docs/testing/injection-corpus.json`, `backend/tests/unit/injection_test.cpp`, `backend/tests/unit/fuzz_test.cpp`, `backend/src/services/lesson_prompt.{hpp,cpp}`, `answer_prompt.cpp`, `longform_planner.cpp`, `podcast_engine.cpp`, `docs/testing/injection-and-fuzz-2026-12-14.md`.

## 6–7. Code explained
- The test's tag counter is written separately from the product code on purpose: it removes zero-width characters, maps full-width brackets, allows spaces/backslash, then counts `<tag` and `</tag`. If both used the same logic they could share the same blind spot.
- "Same as baseline": instead of hand-writing expected strings for 45 × 7 cases, the test builds the prompt with harmless text, counts tags, and requires every hostile document to give the **same** counts.
- `neutralise_tag` now scans for a bracket (`<` or `＜`), skips whitespace, backslash and invisible characters, an optional slash, then the tag name (invisible characters allowed inside it), and changes only the bracket to `[`. The rest of the text stays readable.
- `wrap_previous_answer`: model output counts as untrusted too, because a model can repeat what a hostile note told it.
- C++ lesson, again: a `for` loop over `corpus()["entries"]` loops over a destroyed temporary; ASan found it. Keep the object in a variable.

## 8. Run
`./podclass_unit_tests --gtest_filter='Injection*:Fuzz*'`; long fuzz: `PODCLASS_FUZZ_ROUNDS=300000`.

## 9. Expected output
All tests pass (562 backend unit tests in total).

## 10. Debug
A failing injection case prints the document id, category and the two tag-count maps. A fuzz failure prints the round number; the seed is fixed so the same round fails again.

## 11. Test
This task is tests; one pre-existing test was updated for the new case-preserving output.

## 12. Connection to next step
Task 4 is the accessibility pass; the real-model injection run waits for your Gemini key.

## 13. GitHub
Commit "Phase 11 task 3: prompt-injection corpus, tag neutralisation hardening, upload fuzzing".

## Honest limits
Structure, not behaviour: no live model was tried with the 45 documents. Disguises not covered: other look-alike brackets (for example U+2039, U+FE64), HTML entities such as `&lt;`, and the same text split across two fields. Fuzzing is seeded mutation, not coverage-guided, and does not touch the HTTP layer or the speech engine.
