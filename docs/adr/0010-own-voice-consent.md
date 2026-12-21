# ADR 0010 - Own voices, with recorded consent

Status: accepted (Phase 12, task 23)

## Context
The project rule is "only original synthetic voices and consented voice datasets; no real-person voice cloning without documented consent". People now want lessons read in their own voice.

## Decision
- A person records a 10-30 s sample and reads a fixed consent sentence containing their name. The server transcribes the consent recording and requires at least 70 % of the sentence's words. Both recordings, the exact sentence, what was heard and the time are kept (that is the documented consent).
- The voice belongs to the account that made it (`own_voices` table). Only the owner can list, play, delete or use it; others get 404. It is not in `VoiceLibrary::all()`, so no default or automatic casting can pick it. Max 5 per person.
- The reference audio is read from the server's own store by voice id. No request can supply audio to clone, so the TTS interface still has no "clone this upload" parameter.
- Speaking is done by an optional add-on process (`PODCLASS_CLONE_URL`) wrapping **Chatterbox** (MIT, 23 languages, watermarked output). ZipVoice was rejected: its weights are CC-BY-NC and it covers only English and Chinese.
- Deleting a voice removes the record and the recordings.

## Consequences / honest limits
- The check proves someone read the sentence, not that the sample voice is the same person. Closing that needs a speaker-verification model (sherpa-onnx has speaker embeddings: future work).
- The consent sentence is English only for now; the add-on does not cover every language (no Urdu, Bengali).
- Not verified here: real Chatterbox output quality, CPU speed, and whether its multilingual model takes a reference recording.
