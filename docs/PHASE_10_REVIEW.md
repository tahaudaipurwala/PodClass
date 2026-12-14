# Phase 10 Review and Sign-off

- **Phase:** 10 — PWA, Android & iOS build configuration, hosted deployment
- **Review date:** 14 December 2026
- **Result:** ⚠️ **Built, but only the web app (PWA) is proven. No phone app and no server container has ever been built or run.** Zero of five acceptance criteria are fully met; one is met as documentation only.

## 1. What Phase 10 produced
| Task | Deliverable | Study notes |
| :--- | :--- | :--- |
| 1 | PWA: manifest, icons, service worker, install and update banner | [task-1](learning/phase-10-task-1.md) |
| 2 | Offline lessons: save audio and lesson text on the device; plays offline | [task-2](learning/phase-10-task-2.md) |
| 3 | Capacitor Android project, server-address screen, opt-in CORS on the server, manifest/APK checker | [task-3](learning/phase-10-task-3.md) |
| 4 | Capacitor iOS project, plist checker, `capacitor://` origin, `docs/IOS_BUILD.md` | [task-4](learning/phase-10-task-4.md) |
| 5 | Dockerfile, nginx and Caddy configs, Compose, `docs/DEPLOYMENT.md` | [task-5](learning/phase-10-task-5.md) |

## 2. Test evidence
Backend 530 unit + 26 integration. Frontend 299 unit; 24 Chromium end-to-end tests (mock backend), including a simulated native shell talking cross-origin. Checks: Chromium installability reports no errors; offline reload and offline lesson playback in Chromium; the Android project check passes (permissions INTERNET, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS only); the iOS Info.plist check passes (one prompt: microphone); the web bundle contains no keys, backend variable names or private addresses.

## 3. Acceptance criteria
| Criterion | Result | Evidence and limit |
| :--- | :--- | :--- |
| PWA installs on desktop Chrome/Edge and Android; cached lessons play offline | ⚠️ **partly** | Installability checked with Chromium's own tool (no errors), offline playback and removal proven in Chromium with the mock backend. Nobody pressed "Install" in Chrome or Edge; Android untested; Safari/Firefox untested. |
| Android debug APK installs and completes the Phase 5 flow on a real device | ❌ **not met** | No APK has been built (Android SDK cannot be downloaded in the sandbox). Needs you: follow `docs/ANDROID_BUILD.md` on Windows. |
| iOS build steps documented and marked "requires macOS + Xcode" | ✅ documented / ❌ unverified | `docs/IOS_BUILD.md` exists and says plainly it was never built. |
| Mobile builds contain no API keys (APK inspected) | ⚠️ **partly** | The web bundle and the copied project files are scanned and clean, and the checker can also scan a real `.apk`; no APK exists yet to inspect. |
| SSE works through the reverse proxy | ❌ **not met** | Configs written; no container runtime, and installing nginx to test was blocked. Untested. |

## 4. Bugs found along the way
Cache lookups missed because of `Vary: Origin` (fixed with `ignoreVary`); the URL field blocked addresses without `https://` (fixed with `noValidate`); the iOS origin `capacitor://localhost` would have been rejected by the server's own CORS validator (fixed); the app bundle once contained the literal emulator address `10.0.2.2` (replaced with a rule and `adb reverse` in the docs).

## 5. Open items carried forward
1. **You, on Windows:** build and run the Android APK (`docs/ANDROID_BUILD.md`), run `npm run check:android` on the APK, and report what happened (install, server address, spoken question with microphone, playback with screen off).
2. **A first real deployment** with the checks at the end of `docs/DEPLOYMENT.md`, or a request to retry the nginx/Caddy test here.
3. **No user accounts or rate limiting:** hosted use is only safe over a VPN or behind proxy Basic auth (web only). This is the biggest gap before any public deployment; plan it in Phase 11 or as a new phase.
4. iOS: needs a Mac; background audio needs an audio-session plugin; app ID may be taken.
5. Offline lessons are web-only (hidden in the native apps); no sync between devices; browsers can evict stored data.
6. Earlier carried items: real-LLM runs, Hindi, human listening, full 20-minute playback on a real device, CI status after the repository move, tags v0.2.0–v0.4.0, Gate G2.
