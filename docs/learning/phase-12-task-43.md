# Phase 12, Task 43: fixes found from real screenshots
1. Goal: fix what looks wrong on screen, not what I assume is wrong.
2. Method: screenshot 8 pages at 1280 and 390 px, read each one.
3. Found: avatars tiny (an older `.character-picker button svg {max-width:6.5rem}` rule won).
4. Found: the page kept its scroll position when you moved to another page.
5. Found: the home form put two file pickers above the notes; the main action was buried.
6. Found: Settings had an orphan card in a 3-column grid.
7. Fix: override the cap, scroll to top on route change, reorder form, 2-column settings grid.
8. Tests: 434 unit and 113 browser tests pass.
9. Pitfall: old CSS rules silently beat new ones; look at the picture.
10. Pitfall: fullPage screenshots show the fixed dock mid-page; that is a capture artifact.
11. Left: login screen not screenshot-checked; podcast, plan, review pages only glanced at.
12. Next: feel on a real phone.
13. Honest limits: no real devices, no Safari, no screen readers.
