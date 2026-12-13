# Building the PodClass Android app

The app is the PodClass web app (`frontend/`) inside a Capacitor shell (`mobile/`). It contains **no server and no API keys**:
you run the PodClass server yourself, and the app asks for its address on first start.

> **Status (honest):** the Android project is generated and its files are checked, but **no APK has been built or run yet**:
> the sandbox this was written in cannot download the Android SDK. Follow the steps below on your Windows machine and
> report what happens; Phase 10 Task 4 builds on that result.

## What you need (Windows 11)
1. **Node.js 24 or newer** (the Capacitor 9 tool refuses older versions): <https://nodejs.org>
2. **Android Studio** (includes the SDK, Gradle and an emulator): <https://developer.android.com/studio>. Open it once and let it install the SDK (API 36/37 as it suggests).
3. This repository.

## Steps
```powershell
cd frontend
npm ci
cd ..\mobile
npm ci
npm run sync            # builds the web app, copies it into the Android project
npm run check:android   # must print "Android check passed"
npm run open:android    # opens the project in Android Studio
```
In Android Studio: wait for "Gradle sync" to finish, pick an emulator or a phone with USB debugging, press **Run**.
Command line alternative (after Android Studio has installed the SDK): `cd android; .\gradlew.bat assembleDebug`
→ `app\build\outputs\apk\debug\app-debug.apk`.

## Pointing the app at your server
1. Start the server with the app's origin allowed:
   `PODCLASS_CORS_ORIGINS=https://localhost` (in `backend/.env`; add `,capacitor://localhost` for the iOS app), then start `podclass_server`.
2. **A phone on your Wi-Fi** needs an `https://` address. Without a certificate, use a tunnel or a reverse proxy that provides one; the app refuses plain `http://` for anything except localhost.
3. **An emulator or a phone on a USB cable, for development:** run `adb reverse tcp:8080 tcp:8080`, then type `http://localhost:8080` into the app. This works in **debug builds only**.
4. Type the address in the app's first screen. "Test and save" asks `/api/v1/health` first. Change it later under **Server** in the menu.

## What the project allows
- Permissions: `INTERNET`, `RECORD_AUDIO` (spoken questions, asked when first used), `MODIFY_AUDIO_SETTINGS`. Nothing else; `npm run check:android` fails if another appears.
- `allowBackup="false"`: notes and lessons are not copied to cloud backups.
- Release builds allow https only. The debug build alone allows http to `localhost`.
- `npm run check:android path\to\app.apk` unpacks an APK (needs `unzip`, e.g. from Git for Windows) and scans every file for key patterns and backend variable names.

## Known limits of this first version
- "Save for offline" is **not available in the app** (it needs the browser's service worker). The app needs the server.
- Lesson audio **may stop when the screen turns off or the app goes to the background**: Android pauses a WebView's audio. A background-audio plugin is planned (Phase 10 Task 4) once this is confirmed on a device.
- Microphone permission pop-up and the voice question flow are untested in the WebView.
- Not signed for release; not on any store. iOS needs a Mac with Xcode: see docs/IOS_BUILD.md.
