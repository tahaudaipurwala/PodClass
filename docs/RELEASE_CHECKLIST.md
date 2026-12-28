# Release checklist: website, Android, iOS

What is verified and what only you can verify. Nothing here deploys anything.

## Website / PWA
- [ ] `git pull`, then `.\scripts\run-dev.ps1` (rebuilds the backend with the account endpoints).
- [ ] Private first: follow `docs/PRIVATE_ACCESS.md` (Tailscale) and `docs/DEPLOYMENT.md`; set `PODCLASS_AUTH=required` and `PODCLASS_INVITE_CODE`.
- [ ] `npm run build` in `frontend` (runs the bundle key check and builds the service worker).
- [ ] Open `#/welcome`, sign up with the invite code, sign out, sign in, change password.
- [ ] Install the PWA from the browser menu on a phone and check it opens offline to the shell.

Verified here: type-check, unit tests, production build, headless browser flows against a mock server.
Not verified here: a real browser on your devices, the real model providers, the MSVC build of the new routes.

## Android
- [ ] `cd mobile`, `npm run sync`, `npm run check:android`, `npm run open:android`.
- [ ] Android Studio: create a release keystore (keep it out of Git), bump `versionCode`/`versionName` in `android/app/build.gradle` (now 1 / 1.0), build a signed AAB.
- [ ] Test on a real phone: microphone prompt, audio playback, rotate, back button.
- [ ] Play Console: privacy policy URL, data-safety form (microphone audio is sent to the server you point the app at), content rating.

## iOS (needs a Mac with Xcode)
- [ ] `cd mobile`, `npm run sync:ios`, `npm run check:ios`, `npm run open:ios`.
- [ ] Xcode: set your team and signing, bump `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` (now 1.0 / 1), archive.
- [ ] Test on a real iPhone: microphone prompt, audio with the silent switch on.
- [ ] App Store Connect: privacy policy, privacy nutrition label, screenshots.

## Known limits
- Native apps cannot sign in to a remote server yet (cookies are same-origin only). Use the PWA for account-based use, or add token sign-in first.
- Both app checks passed (permissions: internet and microphone only), but neither app has been run on a device by me.
- Do not tag v1.0.0 until you have run the web and phone checks above.
