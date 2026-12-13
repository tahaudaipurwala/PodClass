# Long-form session measurement (Phase 9, Task 3)

`fake_llm.py` is a fake OpenAI-compatible model (port 18997): it returns a fixed 4-part outline and, for each part, a
10-segment lesson built from the battery sentences in `../podcast-sample/sample_scripts.py`. **No real model wrote
anything here**; the run measures the pipeline and the real Kokoro voices only.
`measure_session.py` creates a 20-minute session on a running server, times each part, moves the listener
position to open the gate, and prints each part's audio length.

Run on a CPU-only sandbox (real Kokoro, English), server lookahead 1:

| Step | Result |
|---|---|
| Outline | 4 parts x 5 planned minutes |
| Part 0 ready | 124 s after the request |
| Part 1 ready | 245 s (written straight after part 0) |
| Idle with the listener on part 0 | parts 2 and 3 stayed `pending` (gate closed); no model call made for them |
| Listener moved to part 1 -> part 2 ready | 127.5 s |
| Listener moved to part 2 -> part 3 ready | 127.1 s |
| Audio per part | 310.5 s, 312.3 s, 317.4 s, 315.9 s (total 1256 s = 20.9 min for 20 planned) |
| Delete the session | 40 audio files (58 MB) removed, 0 left |

Reading: a part takes about 125 s to write and voice and plays for about 312 s, so the next part is ready about
2.5x sooner than the listener needs it. The wait before the first sound (about 2 minutes) is the cost of waiting for a
whole part; the web app should start playing a part's segments as they stream (Task 5). Playback was not simulated
in real time, and a real model's writing time is not included.
