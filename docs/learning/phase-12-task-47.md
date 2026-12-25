# Phase 12, Task 47: streaming live call
1. Goal: the call must feel like a phone call: voice greeting at once, no waiting for a whole answer, typing always works, mute never breaks anything.
2. Why the old call was slow: every turn was upload -> transcribe -> think -> synthesise -> download. A streaming call keeps one socket open and moves audio both ways as it is produced.
3. Relay: `realtime/` (Node + `ws`). Browser <-> relay <-> Gemini Live. The key lives only in the relay, read from `backend/.env`. Same-origin check on the handshake, 20-session cap, message size caps.
4. Protocol: binary up = PCM16 16 kHz; binary down = PCM16 24 kHz; JSON for control and captions. Documented Gemini message names: `setup`, `realtimeInput` (audio, text, audioStreamEnd), `serverContent` (modelTurn, interrupted, turnComplete, input/outputTranscription), `goAway`.
5. Greeting: after `setupComplete` the relay sends a text trigger, so the character speaks before the student does.
6. Capture: an AudioWorklet resamples any microphone rate to 16 kHz in 40 ms frames (unit-tested with sine waves at 48/44.1/16 kHz).
7. Playback: each chunk is an AudioBuffer started at the end of the previous one on the AudioContext clock, so chunks join without gaps (Chromium test measures the gap).
8. States: connecting, listening, hearing (you talk), thinking, speaking; mute is a flag, not a state that ends the call.
9. Barge-in: local loudness detector (strict while it speaks) cuts queued audio at once; relay drops the rest of the old answer only if one is open (a stale flag would eat the next answer).
10. Memory: the log keeps only the words heard: played seconds / queued seconds scales the word count.
11. Fallback: if the relay or key is missing, the old call runs and says it is slower.
12. Tests: relay with a fake Gemini (7), hook with fake socket/audio (9), worklet (3), Chromium end to end with the real relay and fake mic.
13. Honest limits: the real Gemini Live service, speech quality, real latency, free-tier quotas, echo in real rooms, Safari, phones were NOT tested; the endpoint auth style (`?key=`) and model names come from docs/knowledge and must be confirmed with your key.
