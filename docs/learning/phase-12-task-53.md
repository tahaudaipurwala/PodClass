# Phase 12, Task 53: flagship landing, device frames, wide-screen sidebar, Zod schemas
1. Goal: finish the public site and workspace visuals in the existing plain-CSS system, with all earlier tests intact.
2. Header: blur already existed from 768 px; added section buttons (scroll to `#features`, `#how`, `#faq`), the theme switch and a shimmer CTA. Buttons, not `#id` links, because the app's routes live in the hash.
3. Device frames: `SafariFrame` and `Iphone15ProFrame` in `ui/DeviceFrames.tsx`, drawn with CSS variables; the hero `.scene` tilts them with the pointer (`--rx/--ry`) and a `BorderBeam` runs on the browser.
4. `Particles`: one canvas, ~46 dots, colours read from `--particle-a/--particle-b` (indigo/amber dark, cobalt/emerald light); a MutationObserver on `data-theme` re-reads them; still frame under reduced motion; paused offscreen and in hidden tabs.
5. `Workflow`: SVG with curves and a travelling dash pulse per curve (`stroke-dashoffset`); the caption says the same in words.
6. `Metrics` read counts from code (languages, tiles); `WorksWith` marquee has no invented quotes or logos; `Faq` is an accordion (`aria-expanded`); the footer states facts, not links (see 11).
7. `BlurFade inView`: motion's `whileInView` with `once`; off under reduced motion. Applied to the new sections and the bento.
8. Sidebar: `AppSidebar`, 1360 px and up, collapsed state in `localStorage`, `Ctrl/Cmd+B`, 44 px targets; at that width the header link row is hidden.
9. Cards already had the cursor spotlight (`--mx/--my`), so no change.
10. Zod: `schemas/api.ts` has request and response schemas; a compile-time `Same<>` check ties them to the app types. The hand parsers in `api/client.ts` stay in charge of real parsing.
11. Pitfalls: (a) the first sidebar breakpoint (1100 px) hid the header nav on the 1280 px test screen and 5 e2e tests failed; moved to 1360 px. (b) Footer links repeated nav names, which broke `getByRole("link")` tests; the footer has no app links. (c) An FAQ panel labelled "Which languages work?" matched `getByLabel("Language")`; panels carry no label.
12. Not done: Tailwind/shadcn, login and roles (no accounts to protect), shared Expo package, Globe.
13. Honest limits: seen only in sandbox screenshots of Chromium; Safari, phones and real pointer feel not checked; particle cost on weak phones unmeasured; request schemas are not yet used to block bad input before sending.
