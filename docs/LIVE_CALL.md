# Live call (talk to an animated character)

Open **Live call**, pick a character (Mira, Arjun, Zed the robot, Nana Lou: all original), choose **Just talk** or **Practise a language** (then also the language to explain things in, and your level), and press Start.

## How a turn works
1. You speak; when you pause for about a second and a half, the page stops listening and the speech-to-text model writes down what you said. If the server cannot listen in that language, you type instead.
2. The AI answers in 1-3 short sentences. In language mode it also gives a short meaning (`EXPLAIN`) and, when you made a mistake, a gentler "Better:" line (`FIX`).
3. The reply is spoken by a voice for that language and the face moves its mouth with the loudness of the sound. The microphone is off while the character speaks, so it never hears itself.
4. Press **Interrupt** to stop it mid-sentence. **Mute** and typing are always available.

## Honest limits
- It is turn-taking, not a continuous two-way stream. Each turn costs the AI call plus the voice (the page shows nothing about timing, but `POST /api/v1/live/turn` returns `timings_ms`). On Google's free tier a slow answer is expected; I could not measure real delays.
- The face is a cartoon drawing. The mouth follows loudness, not individual speech sounds, so it is not accurate lip-sync.
- You cannot interrupt by speaking, only by pressing the button (speaking over it would need echo cancellation tested on real devices).
- The listening pause (1.4 s) and loudness threshold are guesses that have not been tuned on real microphones or in noisy rooms.
- Only languages the server has a voice for can be spoken; only English and Hindi can be listened to (more with other speech models).
- Replies are not checked for correctness: a language tutor AI can make mistakes. Each spoken reply is saved as a small audio file on the server.
- The conversation lives in the page; closing it forgets it.
