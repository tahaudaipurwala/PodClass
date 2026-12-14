# Phase 11, Task 4 — Accessibility pass

## 1. Concept
Accessibility means people using a keyboard, a screen reader, zoom, high contrast or reduced motion can do everything. The standard is WCAG 2.2 AA. A single-page app has to do by hand what a normal page load gives for free: a new title, and focus at the top of the new content.

## 2. Architecture
`App.tsx` `usePageChrome` (title from the `h1`, focus into `main` on navigation) → `styles.css` tokens (colour, control border, target size, reduced motion) → tests in `e2e/a11y.spec.ts` and `src/styles.test.ts`.

## 3. Workflow
write the checks first → run → fix what fails → keep the checks as regression tests.

## 4. Technology
axe-core via `@axe-core/playwright`, Playwright keyboard and computed-style APIs, a `MutationObserver`, WCAG contrast formula.

## 5. Files
`frontend/e2e/a11y.spec.ts`, `frontend/src/styles.test.ts`, `frontend/src/App.tsx`, `frontend/src/styles.css`, `docs/testing/accessibility.md`.

## 6–7. Code explained
- **Title:** a `MutationObserver` on `<main>` copies the first `h1` into `document.title`, so a lesson title that arrives after loading is picked up. Screen readers read the title when you change page; a fixed "PodClass" says nothing.
- **Focus:** on a route change `main` (it has `tabIndex=-1`) gets focus; otherwise a keyboard user presses Enter on "Library" and focus stays on the link in the header. `main:focus-visible {outline:none}` is fine because `main` is not a control.
- **Contrast:** `(L1+0.05)/(L2+0.05)` with the WCAG luminance formula. Text needs 4.5:1; the edge of an input and the focus ring need 3:1. The old border colour was 1.3:1, so a text box was almost invisible to a low-vision user although axe was happy (axe does not measure borders).
- **Target size:** 44 px inputs, 24 px checkboxes.

## 8. Run
`npm run build && npx playwright test e2e/a11y.spec.ts`; `npx vitest run src/styles.test.ts`.

## 9. Expected output
33 accessibility e2e checks pass; 24 contrast checks pass; whole suite: 323 unit and 57 Chromium e2e tests.

## 10. Debug
Title test fails only on one page → that page has no `h1` or two. Focus test fails → `#main` missing in that branch of `App`. A contrast failure prints the token names.

## 11. Test
See 8. The earlier phases' axe scans remain.

## 12. Next
Task 5: README "known limitations", a full re-run of everything and the Phase 11 review.

## 13. GitHub
Commit "Phase 11 task 4: accessibility pass".

## Honest limits
Automated only, Chromium only, no screen reader, no real users. See `docs/testing/accessibility.md` for the list.
