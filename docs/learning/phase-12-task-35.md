# Phase 12, task 35: interface redesign, part 2

1. **Goal.** First-run welcome, nicer lesson page and player, real app icons and splash screens.
2. **Cause or need.** The native projects still had the Capacitor default icon and white splash.
3. **Approach.** CSS layer for the lesson page; one small component for the welcome card; a script drew the icons and splash from plain shapes.
4. **Built.** `ui/Welcome.tsx` (+ test), CSS in `ui/ui.css`, Android mipmaps/splash/background, iOS icon and splash.
5. **Where.** Changelog T35.
6. **Safety.** No new libraries; the card stores only a flag; native checks still pass (permissions unchanged).
7. **Tests.** 2 unit tests, all end-to-end suites, project checks for Android and iOS.
8. **Run.** tsc, vitest, build, Playwright, `node mobile/scripts/checkAndroid.mjs` and `checkIos.mjs`.
9. **Result.** Passed. My first welcome layout broke on phones (words one per line); automated tests did not notice, a screenshot did.
10. **Secret check.** Clean.
11. **Not checked.** Real devices; finished-lesson page by eye; podcast studio and settings beyond colours.
12. **Honest limits.** The adaptive icon keeps the bars inside the safe zone by calculation, not by seeing it on a launcher.
13. **Next.** Look at the lesson page with a real finished lesson, restyle podcast studio and settings, then a real device build.
