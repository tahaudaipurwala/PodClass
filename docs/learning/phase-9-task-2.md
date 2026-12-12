# Phase 9, Task 2 — The long-form planner (outline and chunking)

## 1. Concept
One lesson covers a few minutes. A 30-minute listening session is too much to ask a model to write in one go (it drifts, repeats, and the student waits minutes before hearing anything). So the session is planned first as an OUTLINE: an ordered list of parts, each a focused lesson on one topic from the student's own material. Task 3 writes and voices the parts one by one; this task produces and checks the outline.

## 2. Architecture
`LongFormPlanner` has the same shape as the lesson and podcast engines: notes -> limits -> prompt -> LLM (forced JSON schema) -> `parse_plan` -> one repair call if the plan breaks a rule. `longform_validator` holds the rules; `domain/longform.hpp` holds the plain data (`PlanPart{title, focus, minutes}`, `LongFormPlan`).

## 3. Workflow
`plan(notes, {language, target_minutes}, token)` -> `GeneratedPlan{plan, attempts, model, tokens, near_target}`. Errors: `InvalidArgument` (no model call), `ParseError` (still invalid after one repair), `Cancelled`, or the provider's own error.

## 4. Technology
nlohmann::json, the existing `ILLMProvider` with a response schema, the existing `wrap_source_material` prompt-injection defence.

## 5. Files
`domain/longform.hpp`, `services/longform_validator.{hpp,cpp}`, `services/longform_planner.{hpp,cpp}`, `tests/unit/longform_planner_test.cpp`.

## 6. Complete code
See the files above (about 400 lines with tests of about 190).

## 7. Important code explained
- Rules the schema cannot express live in `find_plan_problems`, and every problem is a sentence ("Part 3 is 2 minutes; each part must be 3 to 10 minutes.") so it can go straight back to the model.
- Two tolerances on the total length: more than 50% away from the request is refused (and repaired once); more than 20% away is accepted but `near_target=false`, so the UI can say "this plan is 20 minutes, not 30" instead of silently under-delivering.
- Part titles must differ (case-insensitively) so two parts do not explain the same thing; a part's "focus" tells the lesson writer exactly what to cover.
- Temperature 0.3: an outline should be steady, not creative.

## 8. Run
Unit tests only so far (no endpoint yet; Task 3 adds the session service and routes).
`podclass_unit_tests --gtest_filter='Plan*'`

## 9. Expected output
14 tests pass. Example valid outline for 20 minutes: four parts "What a battery stores" / "The two metals" / "Moving charge" / "Putting it together", five minutes each.

## 10. Debug common problems
- "The parts add up to N minutes" after repair -> the model ignores the length; the target is only a request, so raise the tolerance or add parts yourself.
- Hindi plan refused as English -> the script check wants Devanagari letters in titles and focus.

## 11. Test
14 new unit tests: shape errors, each rule's message, the 50% / 20% tolerances, language mismatch, Hindi, repair path, double failure, bad requests make no call, notes cannot close their block, prompt content. 496 unit tests pass under ASan/UBSan.

## 12. Connection to next module
Task 3 stores the plan, then for part n writes a lesson with `focus` and a short summary of earlier parts, voices it, and starts part n+1 while the student listens to part n.

## 13. GitHub workflow
Commit "Phase 9 Task 2: long-form planner" to `main`.

## Honest limits
- Tested only with a fake model; a real model's outlines (overlap between parts, sensible order, minutes that add up) are unmeasured. No Gemini key here.
- "Topic-aware" means the MODEL groups by topic from the notes; there is no separate algorithm that checks the parts really cover the whole material.
- Notes are still limited to 20,000 characters (about 3,500 words), so very long documents must be split by the student for now.
