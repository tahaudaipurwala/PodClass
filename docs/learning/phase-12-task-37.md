# Phase 12, task 37: settings page checked

1. **Goal.** See the settings page with data and scan it for accessibility.
2. **Cause or need.** It only ever showed an error in my test setup.
3. **Approach.** Teach the test server the status endpoints; screenshot; scan.
4. **Built.** Mock endpoints, a plural fix, a pill style, two scan routes (one corrected).
5. **Where.** Changelog T37.
6. **Safety.** Test server only; no keys shown anywhere.
7. **Tests.** Accessibility suite 82/82, all other suites 100/100.
8. **Run.** tsc, vitest, build, Playwright.
9. **Result.** Passed. A wrong address in an old test meant the podcast studio had never been scanned; now it is.
10. **Secret check.** Clean.
11. **Not checked.** Dark mode by eye, real data.
12. **Honest limits.** Test-server numbers are made up; they prove layout, not behaviour.
13. **Next.** Real device builds; your Check everything report.
