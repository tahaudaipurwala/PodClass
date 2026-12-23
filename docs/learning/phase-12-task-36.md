# Phase 12, task 36: look-over of lesson page and player

1. **Goal.** See the finished lesson page and player, and fix what shows.
2. **Cause or need.** Part 2 restyled them without ever seeing them.
3. **Approach.** Drive the test site to a finished lesson, press Listen, take screenshots in light and dark.
4. **Built.** CSS spacing, global accent colour, a guard in `GroundingBadge`.
5. **Where.** Changelog T36.
6. **Safety.** None affected.
7. **Tests.** Existing suites; screenshots by eye.
8. **Run.** tsc, vitest, build, Playwright.
9. **Result.** Passed; two real defects found only by looking (NaN%, blue radio buttons).
10. **Secret check.** Clean.
11. **Not checked.** Settings page by eye, real devices.
12. **Honest limits.** Automated tests cannot see colour theme leaks or odd text; only a person looking can.
13. **Next.** Settings page with real data, then a real device build.
