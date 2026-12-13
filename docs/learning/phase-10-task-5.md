# Phase 10, Task 5 — Container, reverse proxy and deployment guide

## 1. Concept
A phone cannot reach `localhost` on your laptop, and iOS refuses plain http. A hosted setup puts a **reverse proxy** in front of the backend: it speaks https to the world, serves the web app's files, and forwards `/api` to the C++ server over a private network. The server itself runs in a **container** so it starts the same way everywhere. The one trap is **Server-Sent Events**: proxies like to collect output before sending it, which would make lesson progress arrive in one lump.

## 2. Architecture
browser/app → nginx (TLS, static files, `/api` forwarded unbuffered) → `podclass_server` in its own container → a `/data` volume. Keys only in the server's environment.

## 3. Workflow
build images → fill `deploy/.env` → add certificates → `docker compose up -d --build` → run the post-deploy checks.

## 4. Technology
Docker multi-stage builds (Ubuntu 24.04 + vcpkg at the pinned baseline), nginx 1.27, Caddy as an alternative, Docker Compose.

## 5. Files
`backend/Dockerfile`, `deploy/proxy.Dockerfile`, `deploy/nginx.conf`, `deploy/Caddyfile`, `deploy/docker-compose.yml`, `.dockerignore`, `docs/DEPLOYMENT.md`.

## 6–7. Code and the important parts
- **Server image:** build stage compiles with the *same* vcpkg baseline as the tests; the runtime stage holds only the binary, `espeak-ng` (Hindi), CA certificates, and runs as a non-root user (uid 10001). Settings and keys come from the environment at run time; the `--env-file` points at a missing file on purpose, which the server treats as "no file".
- **Models are not in the image** (hundreds of MB): they are mounted read-only.
- **nginx `/api/`:** `proxy_buffering off`, `gzip off`, HTTP/1.1 with an empty `Connection` header, one-hour read timeout. The backend also sends `X-Accel-Buffering: no`, which nginx obeys even if the config is wrong.
- **Caddy:** `flush_interval -1`.
- **`sw.js`/`index.html` `no-cache`:** otherwise users could be stuck on an old service worker.
- **No accounts exist.** The guide says so first, and offers: private VPN, or Basic auth at the proxy (web only).

## 8–9. Run and expected output
`docker compose up -d --build` → `https://your-name/` shows the app; the lesson page updates progress step by step.

## 10. Debug
- Progress appears only at the end → buffering: check `proxy_buffering`, a CDN or another proxy in front.
- 502 → backend container not running: `docker compose logs podclass`.
- Browser shows an old version → cache headers on `sw.js`.
- App says "refused" → `PODCLASS_CORS_ORIGINS`.

## 11. Test
What *was* run: the Compose file parses (PyYAML) and lists the two services. Nothing else could be executed.

## 12. Connection to next step
Phase 10 review: tick only what the user's own Windows/Android run and the first real deployment prove.

## 13. GitHub workflow
Commit "Phase 10 task 5: container image, reverse proxy configs and deployment guide".

## Honest limits
- **No image was built and no proxy was run.** The sandbox has no Docker daemon, and an automatic safety check blocked my attempt to install nginx to test it; I did not try another route. So "SSE works through the reverse proxy" is **not met**.
- The sherpa-onnx (speech) option in the Dockerfile is the least certain part: library paths and the runtime libraries it needs were not tried.
- The Dockerfile copies the repository twice (wasteful but harmless); the vcpkg build will be slow and uncached.
- No accounts, no rate limiting, no TLS tests (certificate setup is yours).
