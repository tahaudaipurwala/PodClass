# PodClass on Windows: from zero to a lesson on screen

Everything here was assembled from what actually happened on a real Windows 11 machine (vcpkg, MSVC, Vite). Steps marked **(not run by me)** were written from the docs, not executed on Windows.

## 0. Once: tools
Visual Studio 2022 with "Desktop development with C++", Git, Node 24 or newer, and vcpkg in `C:\vcpkg`.

## 1. Get the code and build the backend
```powershell
cd ~\Documents
git clone https://github.com/tahaudaipurwala/PodClass.git   # or: git pull
cd PodClass\backend
# open a Developer PowerShell for VS 2022, then:
$env:VCPKG_ROOT = "C:\vcpkg"
cmake --preset dev          # first time: 15-30 minutes (OpenSSL builds from source)
cmake --build --preset dev
```
Unit tests: `.\build\dev\podclass_unit_tests.exe` and `.\build\dev\podclass_integration_tests.exe`.

## 2. Put your key in `backend\.env`
```
GEMINI_API_KEY=AQ.your-key-here
```
Keys that start with `AQ.` are Google's newer authentication keys; PodClass sends them the same way as old `AIza` keys (the `x-goog-api-key` header).
Then check the key and the network, away from PodClass:
```powershell
cd ..
.\scripts\check-gemini.ps1
```
- "OK in ... ms" for both steps: the key works.
- Timeout or very slow: turn off any VPN, or raise `PODCLASS_LLM_TIMEOUT_SECONDS` in `.env`.
- 404 on the model: use one of the model names it printed in `PODCLASS_GEMINI_MODEL`.
- 401/403: make a new key at https://aistudio.google.com/apikey.

## 3. Run it
```powershell
.\scripts\run-dev.ps1
```
This opens the backend in its own window (port 8080) and runs the web app here. Open http://localhost:5173. **"HTTP 502" or "server is not running" means the backend window is not running or crashed: read that window.**
Open **Settings** in the app and press "Test the language model".

## 4. Voices and speech to text **(script not yet run on Windows)**

```powershell
.\scripts\setup-speech.ps1            # speech-to-text "base"; add  -Stt small  for better listening
```

It downloads the speech engine, the Kokoro model (English, Hindi, Spanish, French, Italian, Portuguese), one voice pack for each of ~16 more languages (German, Russian, Turkish, Dutch, Ukrainian, Polish, Czech, Slovak, Slovenian, Swedish, Danish, Norwegian, Finnish, Romanian, Hungarian, Persian, Vietnamese), a multilingual speech-to-text model, installs espeak-ng, and **writes the lines into `backend\.env` for you**. Every URL in it was checked (HTTP 200) on 16 Dec 2026. Then rebuild once **with speech**:

```powershell
cd backend
cmake --preset dev -DPODCLASS_WITH_SHERPA=ON -DSHERPA_ONNX_ROOT=C:\tools\sherpa-onnx-v2.0.3-win-x64-shared-MD-Release
cmake --build --preset dev
```

`run-dev.ps1` prints which languages can be spoken when it starts. Languages without a voice (Japanese, Chinese, Korean, Mongolian, Arabic, Bengali, Tamil, ...) still get lessons, as text. What was and was not checked is in `docs/speech-samples/README.md` (you can listen to the samples there).

## 5. Optional: require sign-in
In `backend\.env`: `PODCLASS_AUTH=required` and `PODCLASS_INVITE_CODE=a-long-phrase`. The first account needs no invite. See `docs/learning/phase-12-task-6.md` for what this does and does not protect.

## Where things are
- Agent: `#/agent`. Review cards: `#/review`. Settings and status: `#/settings`.
- Backend log: the backend window. Data: `backend\data\` (database and audio).


## Voices and listening without the local speech build

If you only put `GEMINI_API_KEY` in `backend\.env`, PodClass still speaks and listens in all 44 languages through Google (the text of each lesson, or your recording, is sent to Google and counts against your free quota). Local voices, when installed (`.\scripts\setup-speech.ps1` + the speech build), are used first. Set `PODCLASS_CLOUD_VOICE=off` to keep everything on your machine.
