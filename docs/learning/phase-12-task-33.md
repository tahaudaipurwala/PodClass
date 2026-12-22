# Phase 12, task 33: interface redesign, part 1

1. **Goal.** A modern look for web, Android and iOS: gradients, glass, 3D accents, easy thumb navigation.
2. **Cause or need.** The first interface was plain and the menu had 12 links in a row.
3. **Approach.** Change the colour tokens and add one style layer (`ui/ui.css`) so every page changes at once; rebuild only the shell and home. 3D from CSS transforms, no images.
4. **Built.** `ui/Icon.tsx`, `AppNav`, `ThemeToggle`, `Hero` (scene and tiles), `ui.css`, tokens in `styles.css`.
5. **Where.** Changelog T33.
6. **Safety.** Everything is drawn here, so no third-party licence; no external fonts or scripts; motion respects the system setting.
7. **Tests.** Contrast tokens, 75 accessibility checks, end-to-end suites (updated for the More panel), screenshots.
8. **Run.** tsc, vitest, Playwright, build with bundle check.
9. **Result.** Passed.
10. **Secret check.** Clean.
11. **Not checked.** Real devices, Safari, low-end phone speed.
12. **Honest limits.** Part 1 only. Two lessons learned: backdrop-filter breaks position:fixed children; an opacity fade can make contrast checkers fail.
13. **Next.** Part 2: lesson page and player, podcast studio, settings, onboarding, app icons and splash.
