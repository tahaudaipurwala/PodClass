# Phase 12, task 31: quiz mode with scores

1. **Goal.** Quick multiple-choice quizzes from a lesson, with a score, a timer option and a list of weak topics.
2. **Cause or need.** Viva practice was open-answer and graded by a model; students also want fast, exactly-marked questions.
3. **Approach.** The model writes questions; the server validates, shuffles and marks. Answers stay on the server until a question is answered.
4. **Built.** `QuizService`, `quiz_routes`, ownership rule for `quiz`, `QuizPage`, `quiz/history.ts`, lesson link, route.
5. **Where.** Changelog T31.
6. **Safety.** Lesson text is neutralised and tagged as data; other users get 404; limits on count and size.
7. **Tests.** Unit (hidden answers, marking, shuffle spread, malformed items, bad inputs), real server (15 checks), frontend (flow, timer, errors, history, weak topics), accessibility.
8. **Run.** 696 unit, 26 integration, 421 frontend tests, tsc, build, Playwright.
9. **Result.** Passed.
10. **Secret check.** Clean.
11. **Not checked.** Question quality with a real model; real devices.
12. **Honest limits.** A model can write an unclear question or two defensible answers; the app says so on the start screen. The timer is a convenience in the browser, not an exam-proof clock (the server does not enforce it). History is per browser.
13. **Next.** Full bug sweep.
