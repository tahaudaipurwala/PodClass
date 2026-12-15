# Phase 12, task 5: grounding check ("is this from my notes?")

## 1. Concept
A tutor that sounds sure but invents things is the main risk of AI teaching. The student's notes are the source of truth for the lesson, so we measure, for each spoken sentence, whether its key words come from those notes. A low score does not mean "wrong"; it means "the model added this, check it".

## 2. Architecture
`services/grounding` (pure) -> `LessonService::run` scores each segment while the notes are still in memory -> `segments.grounding` column (schema v9) -> `grounding` field in the lesson JSON -> `GroundingBadge` in the lesson view. The notes themselves are not stored.

## 3. Workflow
notes -> content-word set (lower-case, light stemming, stopwords out) -> for each sentence of a segment: share of its content words found in the set -> sentence is *grounded* at >= 0.5; sentences with fewer than 3 content words get no verdict -> segment score = grounded / counted (or -1 when nothing to judge).

## 4. Technology
Word overlap only. No model call, so it is instant, free, offline and testable. The cost is that it is crude (see limits). A model-based claim verifier is the planned upgrade (roadmap 1.2) and needs the live model.

## 5. Files
`services/grounding.*`, changes in `lesson_service.cpp`, `lesson_json.cpp`, repository (migration v9), `tests/unit/grounding_test.cpp` (+1 repository test), web `LessonPage.tsx` (badge), types and client.

## 6-7. Important code
- Words are runs of ASCII letters/digits and any non-ASCII bytes, so Devanagari words work; the danda "।" is explicitly a separator.
- Plural/-ing/-ed stripping makes "resistors limits" match "resistor limit".
- Old lessons have `-1` (not checked) and the badge is hidden for them.

## 8. Run
Make a lesson; each part shows "Mostly from your notes (87%)", "Partly...", or "Mostly added by the model (..): check it".

## 9. Expected output
Unit tests: a sentence built from the notes scores > 0.8; an unrelated sentence is flagged; the score of two sentences with one grounded is 0.5. Over HTTP with the fake lesson model (text unrelated to the notes) all parts scored 0.0, as they should.

## 10. Debug
Everything shows "added by the model": the notes may be in another language than the lesson (Hinglish lesson from English notes shares few words). Words are compared exactly after light stemming.

## 11. Test
7 grounding tests + 1 storage test; 1 web test. Totals: 595 backend unit, 26 integration, 332 web, 57 browser.

## 12. Next
Claim-level verification with the model, and sentence highlighting in the UI (the `check()` function already returns per-sentence support).

## 13. Git
Commit on `main`.

## Honest limits
- Word overlap is not meaning. A false sentence made of the notes' words scores high; a correct paraphrase with different words scores low.
- Translation breaks it: notes in English and a Hindi lesson share few words, so scores will be low and misleading. Not measured on real Hindi lessons.
- The 0.5 threshold and the stopword list were chosen by hand and are not tuned on data.
- Never run against a real model's lessons yet.
- Nothing here shows that students are helped by the badge; that is a study question.
