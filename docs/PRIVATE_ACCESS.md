# Private access with sign-in (VPN first, public later)

This is the route chosen for the first release: only people you invite can use PodClass, and the server is **not** open to the whole internet. Everyone needs an account; new accounts need your invite code. Their lessons are private to each account.

> **Honest status.** The sign-in, invite code, cookie session and per-user ownership are built and tested in the repository (`PODCLASS_AUTH=required`). The public landing page that signed-out visitors see is built and tested in a browser against a mock server. **Not verified:** the Tailscale steps below (written from Tailscale's documented behaviour, not run), the Docker files in `deploy/` (never built), and anything on a real phone.

**See the landing page without changing anything:** open `http://localhost:5173/#/welcome`.

## 1. Turn sign-in on (backend)
In `backend\.env` (never committed) add:
```
PODCLASS_AUTH=required
PODCLASS_INVITE_CODE=<a long random phrase, 20+ characters>
```
Restart the backend. The **first** account created on a fresh server needs no invite code, so make your own account first, then share the code only with people you trust. Check: opening the site signed out shows the landing page with "Sign in" and "Get started"; the app itself is not reachable until you sign in.

## 2. Reach it from your phone over a VPN (Tailscale)
1. Install Tailscale on the PC that runs PodClass and on each phone; sign in to the same tailnet.
2. On the PC, with PodClass running (`.\scripts\run-dev.ps1`), publish the web app inside your tailnet only:
   `tailscale serve --bg 5173` (older versions: `tailscale serve https / http://127.0.0.1:5173`). Tailscale prints an `https://<pc-name>.<tailnet>.ts.net` address. Do **not** use `tailscale funnel`: that opens it to the whole internet.
3. In `backend\.env` add that address so the server's origin check accepts it: `PODCLASS_CORS_ORIGINS=https://<pc-name>.<tailnet>.ts.net`, and set `PODCLASS_COOKIE_SECURE=1` (the address is https). Restart the backend.
4. On the phone open the address, create an account with the invite code, and use "Add to Home Screen".

## 3. Later: a public server
When you want strangers to reach it, follow `docs/DEPLOYMENT.md` (Docker, a domain and HTTPS) and keep `PODCLASS_AUTH=required` plus the invite code, otherwise anyone can spend your AI key's quota. The mobile apps need `PODCLASS_CORS_ORIGINS=https://localhost,capacitor://localhost` as well, and an https server address.
