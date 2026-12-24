# Live call: how it works, and what it is not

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
