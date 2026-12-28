# Deploying the web app on Netlify

**What this does and does not do.** Netlify (like Vercel) serves the *screens* only. The PodClass server is C++ with SQLite and audio engines, so it cannot run on Netlify or Vercel. You need a second place for it (a small VPS, Fly.io, Render, or your own computer through Tailscale). Without a server behind it, the site loads but cannot make a lesson.

## Why Netlify rather than Vercel
- Netlify's free plan allows commercial use; Vercel's free "Hobby" plan is for non-commercial projects only (check its current terms).
- Both do static hosting plus a proxy rule equally well for this app. You already know Netlify, which counts.
- Neither was tested with PodClass's streaming (Server-Sent Events) through its proxy. See "Not verified" below.

## Steps
1. Put the server somewhere with a public https address and start it with `PODCLASS_AUTH=required` and a `PODCLASS_INVITE_CODE` (see DEPLOYMENT.md). Keep all AI keys in that server's environment only.
2. In Netlify: **Add new site, Import from Git**, pick this repository. It reads `frontend/netlify.toml` (base `frontend`, build `npm ci && npm run build`, publish `dist`).
3. Edit `frontend/netlify.toml`: uncomment the `/api/*` redirect and put your server's address in it. Commit and push; Netlify rebuilds.
4. Open the site, go to `#/welcome`, create the first account.
5. You do not need to set CORS on the server: the browser only talks to the Netlify address, and Netlify forwards `/api`.

## Not verified
- I have no Netlify account or server here, so **nothing has been deployed or tested live**.
- Streaming progress (Server-Sent Events) and large audio through a Netlify proxy may be buffered or cut off. If lessons never show progress, host the web app and server behind one proxy you control (`deploy/Caddyfile`) instead.
- Ollama, which the app tells customers to install, runs on a person's own computer. A hosted server cannot reach it, so a hosted server depends on its cloud keys alone, and a public site will hit free-tier limits quickly.
- The phone apps cannot sign in to a remote server yet.
