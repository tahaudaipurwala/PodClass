# Phase 12, Task 45: the live call as a video call, and visible waiting
1. Problem: a stuck "Thinking..." with no reason, and a small plain call screen.
2. Evidence: the screenshot showed no captions at all, so even the greeting never got an answer: the server's AI call was not returning.
3. Fix 1: Gemini interactive calls have a 30 s total budget (lessons keep theirs).
4. Fix 2: the page counts seconds, and at 10 s reads /status: no key, a provider resting with its last error, or "not answered yet".
5. Fix 3: 35 s client limit, Try again, text box always usable.
6. Design: 16:10 video tile (4:5 on phones), name chip, timer, self-view with bars, captions over the video, glow when speaking (accent) or listening (green).
7. Motion: drifting light blobs; all off for reduced motion.
8. Removed: rings that rendered as a flat ellipse; replaced by a tile glow.
9. Tests: unchanged logic tests pass; screenshots read at 1280 and 390 px.
10. Pitfall: the e2e mock had no live/turn route, so screenshots showed "no such route"; added.
11. Not done: browser speech recognition as a faster microphone path.
12. Not done: lip-sync beyond the mouth animation.
13. Honest limits: I cannot hear or speak to it; whether your server answers depends on Gemini/Groq/Ollama being reachable from your computer.
