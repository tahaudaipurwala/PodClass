# AI providers and automatic failover

PodClass can use several AI providers at once. You never have to open Settings to switch.

## Add keys (never paste a key into chat)
```powershell
.\scripts\set-key.ps1 groq      # asks for the key without showing it, writes backend\.env
.\scripts\set-key.ps1 claude
.\scripts\set-key.ps1 openai
.\scripts\set-key.ps1 ollama    # no key; asks for the address and model
```
Then restart: `.\scripts\run-dev.ps1`. The `.env` file is ignored by Git.

## How it behaves
- Order: `PODCLASS_LLM_ORDER` (default `groq,gemini,openai,claude,local`). Providers without a key are skipped.
- Slow provider: after about 10 s (35 s for lesson-sized answers; `PODCLASS_HEDGE_SECONDS`) the next one starts in parallel. The first good answer wins.
- Failed provider (quota, down, timeout): it rests for 90 s (quota) or 45 s (down) and the others are used. If all rest, all are still tried.
- Short answers (agent, tutor questions, live call) use a fast lane, so a lesson being written does not make them queue. Nobody waits in a queue longer than 30 s.
- Images need Gemini or Claude.
- Settings shows every provider as Ready or Resting.

## Honest limits
- Quality and JSON-following differ by provider; small local models may fail the lesson format.
- Racing a slow provider can spend a little quota on both.
- Voices (TTS) have their own chain; this page is only about text models.
- Not tested against the real Claude/OpenAI/Groq/Ollama services here (no keys, no network); only against fakes.

## When a provider rejects a request (T55)
The chain moves on not only when a provider is busy (429), down or slow, but also when it **rejects this request** (HTTP 400, for example Groq's "failed_generation: Generated JSON does not match the expected schema") or returns an unusable answer. The next provider (Gemini, Claude, OpenAI or your local model) then takes over, so one provider that cannot do a task never stops the agent. A safety-filter block still stops the chain on purpose. If every provider fails, the error names each one.

## Ollama is the permanent last resort (T62)
- The chain is tried in order: Groq, Gemini, OpenAI, Claude, then Ollama. A service without a key is skipped. One that returns an error or runs out of credit rests for a short time (90 s for a limit, 45 s otherwise) and is tried again afterwards, so a service that recovers takes over again by itself.
- Ollama (`http://127.0.0.1:11434/v1`) is always in the chain. Set `PODCLASS_LOCAL_LLM_URL=off` to remove it.
- With `PODCLASS_LOCAL_LLM_MODEL` empty, PodClass asks Ollama which models are installed and uses the first. Install one once: `ollama pull llama3.2`.
- Honest limit: a small local model is slower and writes simpler lessons, and it cannot read images (only Gemini can).
