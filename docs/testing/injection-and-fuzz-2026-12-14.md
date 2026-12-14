# Prompt-injection and upload-fuzzing run, 14 December 2026

## Prompt injection: structure
Corpus: `docs/testing/injection-corpus.json`, 45 documents in 7 categories (closing tags disguised 12 ways, opening/foreign tags, role override, extraction, tool claims, output manipulation, encodings incl. Hindi and hidden Unicode, structural). Test: `backend/tests/unit/injection_test.cpp` builds seven prompts with each document placed in every untrusted slot and requires the same tag structure as with harmless text.

**Gaps the corpus found (all fixed this task):**
1. Closing tags written `< /source_material>`, `</ source_material>`, with tabs, zero-width characters (also inside the name), full-width `＜ ／ ＞`, or a backslash were **not** neutralised.
2. Notes could **open** our other blocks (`<part_brief>`, `<previous_answer>`, `<lesson_context>`, `<student_question>`…): only `source_material` was cleaned.
3. The "repair" prompts (lesson, outline, podcast) pasted the model's previous answer and the problem list **unfiltered**; a hostile note echoed by the model could close the block there.

After the fix: all 45 documents × 7 builders pass. One older test changed (neutralised tags now keep the original letter case).

**Not proven:** that a real model ignores such text. The system prompt says so and the output is schema-constrained, but no live model was asked. Also not tested: OCR and speech-to-text paths with a real model (the fake-model OCR test exists), the browser display layer against the HTML/XSS sample (the display uses text + KaTeX by design; no new browser test was run).

## Upload fuzzing
`backend/tests/unit/fuzz_test.cpp`: seeded mutations (bit flips, random bytes, truncation, junk insertion, extreme 32-bit values near the header, repeated and deleted chunks) of valid JPEG, PNG, speech WAV, lesson JSON and answer JSON, under ASan + UBSan.
- Default 4,000 rounds per target (about 2 s); long run `PODCLASS_FUZZ_ROUNDS=300000`: about 90 s, **no crash, hang or sanitizer report**.
- Promises checked for accepted images: size never grows, dimensions within limits, orientation 1–8, output ends at the picture's own end marker, and cleaning again changes nothing. For WAV: length within the limit, samples finite and within ±1.
- One apparent failure in the long run was my test's fault: pasted text inside the compressed picture data is part of the picture. The assertion was changed to the real promise (nothing after the end marker).
- Limits: mutation fuzzing from four seed files, not coverage-guided; HTTP layer not fuzzed; the sherpa-onnx and Whisper code that consumes decoded audio was not fuzzed.

## Totals
Backend 562 unit + 26 integration tests pass.
