# Phase 12, Task 41: UI polish round 2

1. **Goal.** Remove joined controls, uneven text and weak pages (Live call, Agent, My voice, Settings, login).
2. **Plan.** One control system in `ui.css`, then rebuild the worst pages on top of it.
3. **Controls.** Labels get top spacing, fields are 14px-radius, buttons sit in gaps, send buttons live inside the composer.
4. **Characters.** SVG people with gradients, glasses, headphones, a robot; the mouth still animates by mood.
5. **Live call.** Pulsing rings, round icon buttons, captions as chat bubbles.
6. **Agent.** Suggestion cards, bubble thread, tool chips, auto-grow composer.
7. **My voice.** Numbered steps, record button with live bars and meter, consent card.
8. **Login.** Split layout, Show/Hide password button (`aria-pressed`).
9. **Settings.** `auto-fit` grid so cards stay even; test buttons wrap in a row.
10. **Tests.** Existing component tests updated; the touch-target scan found a 22px checkbox, now 26px.
11. **Results.** tsc clean, 434 unit tests, 112 browser tests pass.
12. **Pitfalls.** Browser tests use the built site: run `npm run build` first.
13. **Honest limits.** Not verified on real phones, Safari, or with screen readers. The login screen was not screenshot-checked here. Real Gemini behaviour is untested.
