# Live-call relay

Browser WebSocket <-> this relay <-> Gemini Live. Keeps `GEMINI_API_KEY` on the server.

```
cd realtime && npm install && npm test      # 7 tests with a fake Gemini
node server.js                              # reads GEMINI_API_KEY from ../backend/.env or the environment
```
Health: `GET /api/live-call/health` returns `{available, model, sessions}` (never the key). `scripts/run-dev.ps1` starts it.
