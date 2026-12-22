# Phase 12, task 32: bug sweep after features 12-14

1. **Goal.** Find real bugs in the new planner, share, quiz, pack and export code before the user does.
2. **Cause or need.** Large amounts of new code written quickly; my own tests had mocked the exact function that was broken (shared audio).
3. **Approach.** An independent reviewer who had not seen the work read the new code and listed failure scenarios; I checked each against the code, fixed it, and added a test that fails without the fix.
4. **Built.** See changelog T32 (10 fixes).
5. **Where.** Changelog T32.
6. **Safety.** Sharing now needs a recorded owner; revoke cannot silently fail; shared audio is not cached; per-person browser data is cleared on sign-out.
7. **Tests.** Real-client audio address test; plan anchored to its start day; horizon cap; revoke-save-failure; quiz eviction and null topic; real-server re-runs.
8. **Run.** 699 unit, 26 integration, 425 frontend, 75 accessibility, e2e suites.
9. **Result.** Passed.
10. **Secret check.** Clean.
11. **Not checked.** Real phones; Windows MSVC build of the newest backend files; real Gemini output.
12. **Honest limits.** A review by a model finds many but not all bugs; the lesson is to test with the real component, not a mock of the broken part.
13. **Next.** Whatever the user chooses.
