# Phase 12, task 29: study planner

1. **Goal.** Turn an exam date and daily minutes into a day-by-day plan.
2. **Cause or need.** Lessons, reviews and viva practice existed but nothing told the student what to do today.
3. **Approach.** A pure function `makePlan` (easy to test) places tasks on the first day with room; spaced review at +1/+3/+7 days; practice in the last three days.
4. **Built.** `frontend/src/plan` (plan, storage), `PlanPage`, route `#/plan`, nav link, focus ring for date fields.
5. **Where.** Changelog T29.
6. **Safety.** Stored data is re-checked on load (lesson ids must match the id pattern, titles cut).
7. **Tests.** Ordering rules, capacity, overflow listing, bad input, storage damage and blocked storage, the page, accessibility.
8. **Run.** vitest, tsc, build and bundle check, Playwright axe/keyboard/reflow.
9. **Result.** Passed.
10. **Secret check.** Clean.
11. **Not checked.** Real phone use; notifications.
12. **Honest limits.** Lesson minutes are estimates; the plan is per browser, not per account; no push reminders.
13. **Next.** Sharing a lesson.
