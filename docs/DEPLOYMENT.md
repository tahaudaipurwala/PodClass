# Deploying PodClass on a server

> **What was verified (honest status).** The Dockerfiles, `nginx.conf`, `Caddyfile` and `docker-compose.yml` were written but **never built or run**: the project's sandbox has no container runtime, and installing nginx to test the proxy was blocked by an automatic safety check. The pieces they rely on were verified separately: the server runs on Linux/GCC with all tests passing, and it sends `X-Accel-Buffering: no` and the SSE headers. **Whether SSE streams correctly through nginx or Caddy with these files is untested.** Treat the first deployment as the test, using the checks at the end.

## Read this first: sign-in is a gate, not separate accounts
Since Phase 12 you can set `PODCLASS_AUTH=required` (and `PODCLASS_INVITE_CODE=<something long>`, and `PODCLASS_COOKIE_SECURE=1` behind HTTPS). Then nobody can use the server without an account, which protects your AI key. **Each signed-in person sees only their own lessons, podcasts, long sessions, conversations and review cards (Phase 12, T20); things made before accounts existed have no owner and stay visible to everyone signed in. **The native phone apps cannot sign in to a remote server yet**: the session cookie is not sent across origins on purpose, and a token-based sign-in has not been built. A phone added to the home screen from the same web address (a PWA) signs in normally. The text below describes the situation before this and still applies to what is not built.

### (older text) there are no user accounts
PodClass's design calls for email + password accounts in hosted mode (SECURITY_AND_PRIVACY.md §6.2). **They are not built.** Anyone who can reach the server can create lessons with *your* AI key and read every lesson on it.

Safe options today:
1. **Keep it private:** run the server on your own machine or a home server and reach it over a VPN such as Tailscale or WireGuard (works with the Android and iOS apps, via the VPN address, which must be https for iOS).
2. **Public but locked:** put HTTP Basic authentication in the proxy (lines to uncomment in `nginx.conf` / `Caddyfile`). This protects the **browser and installed web app only**; the Capacitor mobile apps cannot sign in this way.
3. A public server for several people needs the accounts work first. Do not do that yet.

## What runs
```
phone / browser ──https──▶ proxy (nginx or Caddy) ──http, private network──▶ podclass_server :8080
                               │ serves the web app files                       │ /data (SQLite + audio, a volume)
                               └ /api/* is forwarded, unbuffered                └ keys only in its environment
```
- The backend listens on `0.0.0.0` **inside the container only**; Compose uses `expose`, not `ports`, so only the proxy can reach it.
- API keys live in `deploy/.env` (Git-ignored) on the server. They are not in any image layer or in the web app (`bundleCheck` runs during the image build).

## Steps (Linux server with Docker)
1. Get a name and certificate. Easiest: the Caddy route (below). For nginx put `fullchain.pem` and `privkey.pem` in `deploy/certs/` (Let's Encrypt via `certbot`, or `mkcert` for a private network).
2. `cd deploy && cp ../backend/.env.example .env`, set `GEMINI_API_KEY`, and `PODCLASS_CORS_ORIGINS=https://localhost,capacitor://localhost` only if you use the mobile apps.
3. Speech: download the Kokoro and Whisper folders into `deploy/models/` (see `docs/setup`). The image must also be built **with the speech engine**, otherwise lessons have no audio: unpack a sherpa-onnx *shared-library* prebuilt into the repository (for example `third_party/sherpa-onnx`) and build with `--build-arg SHERPA_ONNX_DIR=third_party/sherpa-onnx`. This path is the least tested of all.
4. `docker compose up -d --build` (the first build compiles OpenSSL and the other libraries: expect a long time).
5. Open `https://your-name/`.

**Caddy instead of nginx:** replace the `proxy` service with the official `caddy` image, mount `deploy/Caddyfile` at `/etc/caddy/Caddyfile`, the built web files at `/srv`, and publish 80/443. Caddy fetches the certificate itself.

## Why the proxy settings matter
| Setting | Reason |
| :--- | :--- |
| `proxy_buffering off`, `proxy_cache off`, `gzip off` (Caddy: `flush_interval -1`) | Otherwise lesson progress events arrive in one lump at the end |
| `proxy_read_timeout 1h` | Generating a long lesson takes minutes between events |
| `proxy_http_version 1.1` + `Connection ""` | Required for streaming to the upstream |
| Range requests pass through untouched | Audio seeking and offline saving use `Range` |
| `no-cache` on `sw.js`, `index.html`, manifest | A stale service worker would keep users on an old version |
| `client_max_body_size 30m` | Document, image and recorded-question uploads |
| HSTS, nosniff | https only; no content-type guessing |

## Checks to run after deploying (these decide whether the criteria are met)
1. `curl -sN https://your-name/api/v1/health` → JSON.
2. Start a lesson in the browser: progress text must appear **step by step**, not all at the end. From a shell: `curl -sN -H 'Accept: text/event-stream' https://your-name/api/v1/lessons/<id>/events` must print events as they happen.
3. Play audio and seek; in DevTools the audio request returns `206`.
4. Install the web app on a phone; save a lesson for offline; switch to airplane mode; play it.
5. Look at `docker compose logs podclass` for the "Listening/TTS on" lines, and confirm `curl https://your-name/` shows no key (`grep -r AIza` in the served files).
6. If you use the apps: they must be able to reach the server's https address and pass the CORS check (`PODCLASS_CORS_ORIGINS`).

## Updating and backups
`git pull && docker compose up -d --build`. Back up the `podclass-data` volume (`docker run --rm -v podclass-data:/d -v $PWD:/b alpine tar czf /b/podclass-data.tgz /d`); it holds the lessons, progress and audio. Nothing else needs saving apart from `.env`.
