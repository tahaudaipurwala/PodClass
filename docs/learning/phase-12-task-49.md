# Phase 12, Task 49: podcast listen-now
1. Goal: never make the student wait for the whole episode, and never dead-end on a language.
2. Finding: voicing is sequential per voice engine (local engines hold a lock) and ordered; parts are stored one by one with a URL (`turn.audio_url`).
3. So the player can start on part 1 and wait for part n+1: voicing runs faster than playback (about 2.4x in the user's run).
4. `usePodcastPlayback`: index, play/pause/seek, rate, waiting/stalled; server source plays `audio_url` when it exists; device source speaks with speechSynthesis.
5. Device voice: voices filtered by language, a different voice per host when several exist, pitch per host always.
6. Dead end: render answers 503 `voice_unavailable` when no engine speaks the language; the page now sets `serverVoiceMissing` and promotes the device voice.
7. ETA: `useEta` from the recent rate of finished parts.
8. UI: glowing card, large caption text, segment track, speed and source chips; reduced motion respected.
9. Local voices: SherpaTtsConfig.num_threads = clamp(cores/2, 2, 6).
10. Tests: 5 component tests with fake audio and fake speechSynthesis; podcast e2e and axe pass.
11. Pitfall: `.chip` already existed in styles.css; new classes are `lchip`.
12. Not done: parallel script writing for long episodes; installing local English/German voices (run scripts/setup-speech.ps1).
13. Honest limits: not heard with real speakers; device voice quality depends on the browser; thread change unmeasured.
