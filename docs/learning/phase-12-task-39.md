# Phase 12, task 39: native-feel upgrade

1. **Goal.** Apply the two design briefs: installable app feel, adaptive layout, depth, motion, sheets/toasts/skeletons, copy audit.
2. **Cause or need.** The user wants flagship quality on phones and desktop before deployment.
3. **Approach.** Audit first (no alert(), no dialogs, one table set), then foundation CSS, then components.
4. **Built.** `ui/Toast.tsx`, `ui/Skeleton.tsx`, motion hooks in `ui/motion.ts`, bottom sheet in `AppNav`, tile track with dots in `Hero`, data-labels on Settings tables, empty state, meta tags, manifest shortcuts, CSS layer.
5. **Where.** Changelog T39.
6. **Safety.** No new libraries. Toast shows only text we write. Mouse effects gated on a real hover pointer.
7. **Tests.** 4 new unit tests; all end-to-end suites; accessibility scans.
8. **Run.** tsc, vitest, build, Playwright (rebuild first: the browser tests use the built site).
9. **Result.** Passed. Screenshots found one 3D glitch the tests could not see.
10. **Secret check.** Clean.
11. **Not checked.** Real devices and Safari.
12. **Honest limits.** Skipped items are listed in the changelog. The briefs' navy palette was not used on purpose.
13. **Next.** The user tries it on localhost and a phone; then deployment preparation.
