# Phase 12, Task 42: motion patterns from the reference sites
1. Goal: match the feel of Smooothy and Osmo Supply, not just add CSS fades.
2. Sources: their public pages list behaviours (drag, lerp damping, snap, parallax, wipes, masked text, magnetic/velocity cursor, draggable marquee). No code was read or copied.
3. Damping: `damp()` uses 1-exp(-speed*dt), so speed is the same at any refresh rate.
4. Marquee: pointer drag sets velocity; it glides back to a slow drift; endless via modulo; paused off screen.
5. Parallax: native scroll stays (keyboard/screen reader safe); each slide gets `--p` from -1 to 1.
6. Masked text: words rise from an overflow mask, staggered 70 ms.
7. Cursor ring: damped follow, stretches with speed, grows on links; mouse only.
8. Page wipe: five bars on `hashchange`, 0.75 s, aria-hidden, no pointer events.
9. Reduced motion disables all of it.
10. Tests: 434 unit, 113 browser incl. contrast and touch-target scans.
11. Pitfall: CSS marquee animation and JS transform fight; `.is-dragmarquee` turns the CSS one off.
12. Not done: WebGL, smooth-scroll libraries, image-sequence scroll.
13. Honest limits: not felt on a real phone or Safari; I cannot judge "how it feels" from screenshots.
