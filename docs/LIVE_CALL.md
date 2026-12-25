# Live call: how it works, and what it is not

## Streaming call (T47, default when the relay is running)

```
browser  --binary PCM16 16 kHz (40 ms frames) + JSON {start,user_text,audio_end,interrupt,end}-->  relay (realtime/, Node)  --WebSocket-->  Gemini Live
browser  <--binary PCM16 24 kHz + JSON {ready,transcript,interrupted,turn_complete,go_away,error}--  relay  <--serverContent--  Gemini Live
```

- One socket for the whole call (`/api/live-call`; Vite proxies it to the relay on port 8090, `PODCLASS_REALTIME_PORT`).
- The relay reads `GEMINI_API_KEY` from `backend/.env`; the key goes only to Google. Models: `PODCLASS_LIVE_MODEL`, a comma list tried in order (default `gemini-3.8-live,gemini-3.1-flash-live-preview,gemini-2.5-flash-native-audio-preview-12-2025`; Google retires Live models, so check the list). Google's forum shows people seeing large delays on the 2.5 native-audio model even with thinking off, which is why 3.8 is first.
- On `ready` the relay sends a text trigger so the character greets first. Server-side voice activity detection answers about 0.45 s after you stop talking.
- Barge-in: your voice is detected locally (instant: queued audio is cut), the relay stops forwarding the old answer, and Gemini's own interruption is passed on. The conversation keeps only the words that were played (an estimate from played audio / queued audio).
- Mute: `track.enabled = false`, no frames sent, `audioStreamEnd` sent. The socket, memory and any answer in progress are untouched. Typing still works.
- If the socket drops (or Gemini sends `goAway`), the hook reconnects twice with the last 12 turns folded into the system instruction.
- If `/api/live-call/health` says unavailable, the page uses the older turn-by-turn call below and says it is slower.

Not verified (needs a real key, real people): the live Gemini service and its exact latency, free-tier limits, echo in a real room, Safari/iOS, phones. In language-practice mode the written "better sentence" card does not exist in streaming mode: the character says corrections aloud. Local interruption uses a loudness detector, not Silero; speakers without headphones can trigger it (strict thresholds are used while the character talks).

## Turn-by-turn call (fallback)

## Turn pipeline now
1. Hearing: the browser's speech recognition (Chrome/Edge/Safari/Android) gives words while you talk. Chrome sends that audio to Google's speech service. Without it (Firefox), the page records and the server transcribes.
2. Thinking: one request to the server's AI (fast lane, 30 s limit). Words come back first.
3. Voice: a second request asks for the server voice; after 18 s the device's own voice reads the words instead.
4. Interrupting: one microphone stream measures loudness (offline voice detector). If you talk over the character it stops, and memory keeps only the part you heard.
5. Mute: switches the microphone track off. The call, a pending answer and the memory are untouched.

## Not built (honest)
A sub-second speech-to-speech call needs a streaming design the app does not have yet:
- Realtime speech-to-speech (OpenAI Realtime, Gemini Live) over WebSocket/WebRTC. The server would have to relay it, because API keys must never reach the browser, and the C++ server has no WebSocket layer yet.
- Silero VAD model in the browser (this app uses a lighter loudness detector).
- Streaming LLM tokens with sentence-by-sentence streaming TTS.
Today's latency is the AI's thinking time plus the voice. Nothing here can promise under 800 ms.
Next best step if wanted: stream the AI's answer sentence by sentence (server-sent events) and start the device voice on the first sentence.
