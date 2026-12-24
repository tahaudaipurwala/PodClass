# Phase 12, Task 44: failover, speed, live call
1. Problem: one slow provider held everyone; queues allowed 7 minutes; live call did LLM and voice in one blocking request and locked the text box.
2. Failover: `FallbackLlmProvider` keeps a cooldown per provider and races the next one after a soft deadline (hedging).
3. Cancellation: losers get a stop token; threads are joined before returning.
4. Claude: `AnthropicProvider` (Messages API), schema asked for in the system text, fences stripped, errors mapped.
5. Fast lane: `LlmRequest::quick` for agent, tutor, live; queue wait capped at 30 s; lanes 4 long / 8 quick.
6. Live: `speak:false` returns words at once; `/live/speak` gives the voice; 18 s limit then the device voice.
7. UI: text box never disabled; 45 s limit with Try again.
8. My voice: a checklist shows what is missing instead of a silent grey button.
9. Keys: `scripts/set-key.ps1` reads the key hidden and writes backend\.env.
10. Tests: fallback (order, hedge, cooldown, cancel), Claude parse/build; frontend live test for words-first.
11. Pitfall: the default request counts as long (8192 tokens), so tests set both hedge times.
12. Pitfall: custom "Your AI" connection is placed first in the chain.
13. Honest limits: no real providers tested; MSVC build of the new files unverified; own-voice speaking still needs the optional add-on.
