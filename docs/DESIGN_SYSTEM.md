# Design system and blueprint (T50, T51)

Patterns from Magic UI and shadcn/ui (both MIT), re-written for this code base in plain CSS variables with `motion/react`.
No Tailwind and no shadcn CLI: the app has about 470 tests and plain CSS; a migration would add risk without a visible gain.
Credit is in `frontend/src/ui/fx/NOTICE.md`.

## Tokens
Geist Sans and Geist Mono (bundled via `@fontsource-variable`), `--hairline`, `--elev-1`, `--elev-2`, `--ease-out`, warm orange/rose accent
(no purple or blue by the owner's request), tabular numbers on live figures. Every animation is off for `prefers-reduced-motion`.

## Screen map
| Screen | Applied | Not applied (and why) |
|---|---|---|
| Landing (home) | dot field behind hero, existing 3D scene, **Bento** (pipeline beam, NumberTicker stats, orbiting providers, call card), marquee greetings, shimmer primary buttons, blur-fade entrances | Globe/Particles/RetroGrid canvas (battery cost on phones, no data to show); Safari/iPhone device frames |
| App shell | sticky glass header, `layoutId` nav pill, **Ctrl/Cmd+K palette** (all 11 places), spring press on tabs | collapsible sidebar (top bar plus palette covers navigation with fewer clicks) |
| Podcast | Listen card with spotlight and border beam while playing, segment track, staggered page | |
| Live call | orb, character, state text (T46/T47) | |
| Other pages | tokens, buttons, cards, stagger, skeleton and empty classes available | per-page bento redesign (lesson, library, plan, settings, agent) is not done |
| Phone | bottom tab bar with spring press, draggable More sheet, safe-area padding, 44 px targets, 16 px inputs | 3D scene is already hidden or simplified on small screens by the existing CSS |

## Components (`src/ui/fx`, `src/ui`)
BlurFade, BorderBeam, SpotlightCard, NumberTicker, OrbitingChips, PipelineBeam, Bento, CommandPalette.

## Tests
`e2e/motion.spec.ts` (motion on: settles opaque, pill moves, palette, bento, axe, no overflow at 360 px); `CommandPalette.test.tsx`.
