# My voice (own-voice studio)

Needs an optional helper program. The main server works without it; the page then says the add-on is not running.

## Start the add-on
1. Python 3.10+ and, for speed, an NVIDIA GPU (CPU works but is slow; not measured).
2. `pip install chatterbox-tts` (downloads the model on first run, several GB).
3. `python tools/clone_service/server.py --port 8200` (add `--device cpu` if you have no GPU). It listens on 127.0.0.1 only.
4. In `backend/.env`: `PODCLASS_CLONE_URL=http://127.0.0.1:8200`, then restart PodClass.

## Use it
Open **My voice**, type your name, record the sample and the consent sentence, tick the box, **Create my voice**. Your voice then appears in the voice pickers for you only.

## Rules
Only record your own voice. Delete it any time from the same page. See ADR 0010 for what is and is not verified; speech is watermarked by Chatterbox.
