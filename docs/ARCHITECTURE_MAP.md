# PodClass architecture map (T52)

| Layer | What it is | Where |
|---|---|---|
| Web / PWA UI | Vite + React + TypeScript, plain CSS variables, `motion/react` | `frontend/src` |
| Mobile | Capacitor shell around the same web build (Android, iOS needs macOS + Xcode) | `mobile/` |
| API | C++20 backend: gateway with Origin allow-list (CORS), token-bucket rate limit (429), per-route body limits (413), request ids | `backend/src/api`, `backend/src/transport` |
| Live call | Node relay to Gemini Live; same-origin check, 20-session cap, 64 KB frames | `realtime/` |
| Storage | Local files on the server; no accounts and no SQL database | `backend/src/storage` |
| Boundary validation | Hand-written `parse*` functions for REST (`api/client.ts`); Zod for live messages, health and feature flags | `frontend/src/schemas`, `frontend/src/config` |

## Decisions
- **Kept:** C++ backend, Vite, Capacitor. A Next.js/Better Auth/Drizzle/Expo rewrite would replace working, tested parts and add nothing the app needs today.
- **No auth / RBAC yet:** PodClass has no user accounts, so there is nothing to protect with roles. Adding accounts is a product decision (it brings a database, password reset, privacy duties). Not started.
- **Theme:** "Studio Midnight" (dark, default) and "Editorial Paper" (light) per the brief. The dark accent is `#6165F0`, one step from `#6366F1`, because `#6366F1` with a white label is 4.47:1 and the test requires 4.5:1.
- **Colour conflict:** an earlier instruction said "not purple and blue". The newest one names indigo and cobalt, so it was followed. Easy to revert (tokens at the top of `styles.css`).
- **Not done:** Tailwind/shadcn CLI, Safari/iPhone device frames, Globe/Particles, collapsible sidebar, shared monorepo package, Expo client.
