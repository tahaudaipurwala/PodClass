# Building the PodClass iOS app

> **Requires a Mac with Xcode.** Apple allows iOS apps to be built and signed only on macOS. This cannot be done on Windows or Linux, and Windows users cannot test it at all (a cloud Mac service is the usual workaround).
>
> **Status (honest):** the iOS project is generated and its `Info.plist` and packed files are checked by a script, but **it has never been opened in Xcode, built, or run** by anyone. Treat every step below as unverified until you have done it on a Mac and reported back.

The app is the PodClass web app (`frontend/`) inside a Capacitor shell (`mobile/ios`). It contains **no server and no API keys**: you run the PodClass server, and the app asks for its address on first start (see ANDROID_BUILD.md, "Pointing the app at your server").

## What you need
1. A Mac with a current **Xcode** (App Store) and its command-line tools: `xcode-select --install`.
2. **Node.js 24 or newer** (Capacitor 9 requirement).
3. An **Apple ID** (free) to run on your own iPhone for 7 days at a time, or a paid **Apple Developer Program** membership (about 99 USD a year) for TestFlight or the App Store. PodClass has no store listing and none is planned here.
4. Capacitor 9 uses **Swift Package Manager**: no CocoaPods needed.

## Steps (on the Mac)
```bash
cd frontend && npm ci
cd ../mobile && npm ci
npm run sync:ios        # builds the web app and copies it into the iOS project
npm run check:ios       # must print "iOS check passed"
npm run open:ios        # opens ios/App/App.xcodeproj in Xcode
```
In Xcode: select the **App** target → *Signing & Capabilities* → choose your Team (this changes the bundle identifier requirement: `app.podclass.tutor` may already be taken by someone else's account, in which case change it to your own, e.g. `com.yourname.podclass`, in Xcode **and** in `mobile/capacitor.config.json` → `appId`, then sync again). Pick a simulator or your iPhone and press **Run**.

## Pointing the app at your server
- The server must allow the iOS app's origin: `PODCLASS_CORS_ORIGINS=capacitor://localhost` (add `https://localhost` too if you also use the Android app: separate with a comma).
- The address must be `https://`. iOS blocks plain http (App Transport Security) and the project does not weaken that. In the **simulator** only, `http://localhost:8080` reaches a server on the same Mac; iOS release builds will not.

## What the project declares
- One privacy prompt: `NSMicrophoneUsageDescription` (spoken questions). `npm run check:ios` fails if any other prompt (camera, location, photos, contacts…) appears, or if App Transport Security is relaxed.
- `UIBackgroundModes = [audio]` so lessons can keep playing with the screen off. **This setting alone is not enough**: the web view must also start an audio session in "playback" mode, which needs a Capacitor plugin that has not been added or tested. Until then expect audio to stop when the app goes to the background.
- Deployment target iOS 16.0 (from Capacitor's template).

## Known limits of this first version
- Not built, not run, not signed. No TestFlight build exists.
- "Save for offline" is hidden in the app (no service worker there); the app needs the server.
- The microphone flow, safe areas (notch, home bar), the keyboard and background audio are untested on any iPhone.
- Safari's rules for web storage (clearing site data after a period of non-use) apply to a browser, not to the app, but the app's own storage behaviour on iOS was not examined.
