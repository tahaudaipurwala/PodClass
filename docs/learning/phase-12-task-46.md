# Phase 12, Task 46: live call hearing, interruption and orb
1. Goal: feel closer to a voice assistant: quick hearing, interruptible, no lost memory.
2. Hearing: `browserListen.ts` wraps SpeechRecognition; falls back to recording + server.
3. Mic: `useMicMonitor` keeps one stream, reads loudness with an AnalyserNode, never records.
4. Detector: `EnergyVad` follows background noise; start 200 ms, end 700 ms; tested with synthetic levels.
5. Barge-in: speech start while speaking -> `bargeIn()` -> stop voice, abort pending voice, cut memory to the heard part.
6. Mute: only `track.enabled=false` plus cancelling listening; test proves a pending answer and history survive.
7. UI: canvas orb (breathing, ripples, orbit, wobble by level), real mic bars, state text with the character's name.
8. Echo: strict mode while speaking (louder + longer needed); headphones are best.
9. Tests: 442 unit, 113 browser.
10. Pitfall: awaiting `start()` in a test never returns because it includes the whole spoken turn.
11. Pitfall: stale listening results must be ignored: a listen id guards them.
12. Not built: realtime WebSocket speech-to-speech, Silero, streaming TTS.
13. Honest limits: not tried with a real microphone, speakers or Safari; echo handling is untested in real rooms.
