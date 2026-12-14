# Accessibility pass, 14 December 2026

Standard aimed at: WCAG 2.2 level AA. **Method: automated only** (axe-core with the WCAG 2.0/2.1/2.2 A+AA and best-practice rules, Playwright keyboard simulation, computed-style checks, contrast arithmetic). Automated tools find only a part of the real problems. **No human with a screen reader or switch device tried the app.**

## Checks (`frontend/e2e/a11y.spec.ts`, `frontend/src/styles.test.ts`)
| Check | Pages | Result |
| :--- | :--- | :--- |
| axe, light and dark colour scheme | new lesson, podcast studio, long session, library | 0 violations |
| axe | mobile-app server page, also with its error showing | 0 violations |
| One `h1`, one `main`, `lang` set, heading levels never skip down | the 4 main pages | pass |
| Document title names the page | 4 pages | **failed before** (always "PodClass"); fixed |
| Tab through every control: reachable, visible focus indicator, no trap | 4 pages | pass |
| No horizontal scrolling at 320 px with text at 200 % | 4 pages | pass |
| Targets at least 24 px (WCAG 2.5.8; inline links exempt) | 4 pages | **failed before** (text and file inputs 21 px high); fixed to 44 px |
| Moving to another page moves keyboard focus into it | nav → Library | **failed before** (focus stayed on the link); fixed |
| Current page marked with `aria-current="page"` in the navigation | Library | **failed before**; fixed |
| Skip link first in tab order and visible | home | pass |
| Reduced-motion media query present when animations exist | home | pass (the app has almost no animation; a blanket rule was added anyway) |
| Colour contrast of every design token pair, both schemes (text 4.5:1, focus ring and control edge 3:1) | tokens | **control borders failed before** (1.3:1 light, 1.5:1 dark: WCAG 1.4.11); new `--control-border` token (4.1–6.3:1) |

The older Playwright files also run axe on the lesson page with the tutor panel and recorder, podcast pages and session pages (0 violations, earlier phases).

## Changes made
Page titles follow the page's own `h1` (also when a lesson title arrives later); focus moves to the new page's content after navigation (first load untouched); `aria-current` in the navigation; text inputs and the file picker are 44 px high, checkboxes and radio buttons 24 px; control borders strengthened; reduced-motion rule.

## Not done / limits
- No real screen reader (NVDA, JAWS, VoiceOver, TalkBack) and no human keyboard-only session: what is announced, in which order, is unknown. The audio player's live regions (progress, "Listening to part 2") are the part most worth a human check.
- Chromium only. Safari/VoiceOver and Firefox untested.
- States not scanned: hover, disabled (opacity 0.55, exempt from WCAG contrast but hard to read), the PWA install/update banner, the offline-save buttons in every state, the photo-review table with real photos, and error states other than the server page.
- "200 % text" was simulated by setting the root font size, not real browser zoom or OS text scaling; 400 % zoom not tried.
- The lesson's mathematics (KaTeX): output was not checked for screen-reader readability (MathML is hidden behind the visual layer by default).
- Windows High Contrast / forced-colors mode not tried.
- Target-size rule 2.5.8 was checked at 24 px; the 44 px size applies only to inputs and buttons, links in the header are smaller than 44 px.
- No captions or transcripts for audio beyond the displayed lesson text; that text is shown beside the audio, which covers the lesson itself, but not the synthetic podcast's speaker turns beyond what the page displays.
