# Downloads the speech engine and models for Windows and writes the .env lines. Usage (PowerShell, repo root):
#   .\scripts\setup-speech.ps1            # engine + English/Hindi voices + speech-to-text
# Then rebuild:  cd backend; cmake --preset dev -DPODCLASS_WITH_SHERPA=ON -DSHERPA_ONNX_ROOT=<printed path>; cmake --build --preset dev
# The sherpa-onnx v2.0.3 URL is the one verified in docs/learning/phase-2-task-5.md. The model URLs follow the
# project's release naming (tts-models / asr-models) and have NOT been checked from here: a 404 means the name changed;
# open https://github.com/k2-fsa/sherpa-onnx/releases and adjust $models below.
$ErrorActionPreference = "Stop"
$tools = "C:\tools"; $models = "C:\models"
New-Item -ItemType Directory -Force $tools, $models | Out-Null
$rel = "https://github.com/k2-fsa/sherpa-onnx/releases/download"
$items = @(
  @{ url = "$rel/v2.0.3/sherpa-onnx-v2.0.3-win-x64-shared-MD-Release.tar.bz2"; dir = $tools; check = "$tools\sherpa-onnx-v2.0.3-win-x64-shared-MD-Release" },
  @{ url = "$rel/tts-models/kokoro-multi-lang-v1_0.tar.bz2"; dir = $models; check = "$models\kokoro-multi-lang-v1_0" },
  @{ url = "$rel/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2"; dir = $models; check = "$models\sherpa-onnx-whisper-tiny.en" }
)
foreach ($i in $items) {
  if (Test-Path $i.check) { Write-Host "Already there: $($i.check)"; continue }
  $file = Join-Path $i.dir (Split-Path $i.url -Leaf)
  Write-Host "Downloading $($i.url)"
  Invoke-WebRequest -Uri $i.url -OutFile $file
  tar xf $file -C $i.dir
  Remove-Item $file
}
$root = $items[0].check
Write-Host "`n=== Add these lines to backend\.env ==="
Write-Host "PODCLASS_TTS_MODEL_DIR=$models\kokoro-multi-lang-v1_0"
Write-Host "PODCLASS_STT_MODEL_DIR=$models\sherpa-onnx-whisper-tiny.en"
Write-Host "`n=== Rebuild with speech ==="
Write-Host "setx SHERPA_ONNX_ROOT $root   (then open a new terminal)"
Write-Host "cd backend; cmake --preset dev -DPODCLASS_WITH_SHERPA=ON -DSHERPA_ONNX_ROOT=$root; cmake --build --preset dev"
Write-Host "Hindi voices also need espeak-ng (https://github.com/espeak-ng/espeak-ng/releases), see .env.example."
