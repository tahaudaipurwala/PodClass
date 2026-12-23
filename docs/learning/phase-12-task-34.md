# Phase 12, task 34: new colour scheme

1. **Goal.** Remove purple and blue from the interface, as the user asked.
2. **Cause or need.** The first redesign used violet and blue.
3. **Approach.** Colours live in tokens, so change the tokens first, then the few hard-coded colours, then the icons.
4. **Built.** New tokens in `styles.css`, colours in `ui/ui.css` and `ui/Icon.tsx`, theme colour in `index.html` and the manifest, four redrawn PNG icons.
5. **Where.** Changelog T34.
6. **Safety.** No new libraries or assets; icons are drawn by a script from plain shapes.
7. **Tests.** Token contrast unit tests, axe scans in both themes, touch-target checks, all end-to-end suites.
8. **Run.** tsc, vitest, build (the browser tests use the BUILT site, so rebuild before re-running them), Playwright.
9. **Result.** Passed after two fixes: darker text on tinted active tab and eyebrow label; taller range sliders.
10. **Secret check.** Clean.
11. **Not checked.** Real launcher icons, real devices, Safari.
12. **Honest limits.** Orange on a light tint is close to the contrast limit; any new use of the accent colour as small text must be checked. Pages other than the ones scanned were not looked at by eye.
13. **Next.** Part 2: lesson page and player, podcast studio, settings, onboarding, app icon and splash for Capacitor.
