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

## 4. Voices and speech to text **(not run by me)**
```powershell
.\scripts\setup-speech.ps1
```
It downloads the speech engine and models, then prints the `.env` lines and the rebuild command. If a model URL answers 404, open https://github.com/k2-fsa/sherpa-onnx/releases and adjust the script. Hindi voices also need espeak-ng (see `backend\.env.example`). Settings shows what is On.

## 5. Optional: require sign-in
In `backend\.env`: `PODCLASS_AUTH=required` and `PODCLASS_INVITE_CODE=a-long-phrase`. The first account needs no invite. See `docs/learning/phase-12-task-6.md` for what this does and does not protect.

## Where things are
- Agent: `#/agent`. Review cards: `#/review`. Settings and status: `#/settings`.
- Backend log: the backend window. Data: `backend\data\` (database and audio).
