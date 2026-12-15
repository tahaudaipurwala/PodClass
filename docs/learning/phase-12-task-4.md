# Phase 12, task 4: spaced review and a mastery estimate

## 1. Concept
Listening once is weak for memory. **Spaced repetition** shows a card again just before you would forget it; each success pushes the next review further out. A **knowledge estimate** (Bayesian Knowledge Tracing, BKT) keeps one number per concept: the probability the student knows it, updated after every answer.

## 2. Architecture
`domain/mastery` (pure maths) <- `ReviewService` (clock + repository) <- `review_routes`; `IReviewRepository` implemented by `SqliteLessonRepository` (schema v8, table `concepts`, cascades when a lesson is deleted). Web: `ReviewPage`.

## 3. Workflow
Lesson finished -> "Make cards" -> one card per teaching segment (definition, intuition, equation, worked example, code; not intro, recap or quiz) with the lesson's own text as the answer -> `/review/due` -> student recalls, reveals, grades Again/Hard/Good/Easy -> new interval and new knowledge estimate -> card leaves the due list until its time.

## 4. Technology
SM-2 (Wozniak 1990) for the schedule; BKT (Corbett and Anderson 1995) with fixed parameters slip 0.10, guess 0.20, learn 0.15. No model call and no new dependency. **It is SM-2, not FSRS**; the roadmap's FSRS idea needs real review data to fit weights, which we do not have.

## 5. Files
`domain/mastery.*`, `storage/review_repository.hpp`, additions in `sqlite_lesson_repository.*` (migration v8), `services/review_service.*`, `api/review_routes.*`, tests `mastery_test.cpp`, `review_test.cpp`; web `ReviewPage.tsx` and client methods.

## 6-7. Important code
- `schedule()`: quality Again 1, Hard 3, Good 4, Easy 5; ease change `0.1 - (5-q)(0.08 + (5-q)0.02)`, floor 1.3; intervals 1 day, 6 days, then `previous * ease`; Hard x0.8, Easy x1.3; cap 365 days. Again resets and returns in 10 minutes.
- `update_knowledge()`: posterior given a correct/incorrect answer, then add the chance of learning. Hand-checked: p 0.3 + Good -> 0.70976; + Again -> 0.19322 (tests assert these).
- Ordering of due cards is deterministic (due time, lower knowledge first, lesson, segment).

## 8. Run
`#/review` in the app; or `POST /api/v1/lessons/{id}/review-cards`, `GET /api/v1/review/due`, `POST /api/v1/review/cards/{id}/grade {"grade":"good"}`, `GET /api/v1/review/summary`.

## 9. Expected output
Smoke over real HTTP with the fake lesson model: 8 cards from one lesson; grading one Good gave interval 1 day and p_known 0.7098; an invalid grade gave a 400; the summary showed 7 due.

## 10. Debug
- "no such lesson" when making cards: only finished lessons have segments.
- Card seems missing: it was graded and is not due until `due_at`.
- Old databases upgrade automatically to schema 8; an older PodClass refuses a v8 file.

## 11. Test
Unit: 7 maths tests, 6 repository/service tests (cards only from teaching segments, once; due/not due with a fake clock; forgetting; summary; cascade delete). Web: 3 tests. All suites pass: 587 unit, 26 integration, 331 web, 57 browser.

## Addendum: revision episode
`POST /api/v1/review/episode` takes the (up to 6) most overdue cards, writes them into notes and starts a normal lesson with a brief asking for a SHORT recall-style revision (about 3 minutes). The Review page has a button for it and opens the new lesson. Tested with a fake starter (notes contain the card texts; nothing due gives 409). The quality of the spoken revision depends on the model and has not been heard.

## 12. Next
Feed quiz answers from the tutor into the same estimate (1.3).

## 13. Git
Commit on `main`.

## Honest limits
- Cards are self-graded: the student says whether they remembered. Nothing checks their answer.
- The knowledge estimate uses untuned, fixed parameters; it orders cards and shows progress but is not a validated measure of learning. Any claim about its accuracy needs data from a study.
- A card is a whole lesson segment, not a hand-written question; long segments make long answers.
- No accounts, so the review state belongs to the server's one database.
- The spoken revision is a normal generated lesson from the card texts; it was not run with a real model or voice.
