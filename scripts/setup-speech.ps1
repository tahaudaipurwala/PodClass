# One command that makes speech work on Windows: engine + English/Hindi/Spanish/French/Italian/Portuguese (Kokoro) +
# one voice pack per other language + multilingual speech-to-text + espeak-ng, then writes backend\.env for you.
#
# Usage (PowerShell, repo root):
#   .\scripts\setup-speech.ps1                 # everything, speech-to-text "base" (about 200 MB)
#   .\scripts\setup-speech.ps1 -Stt small      # better listening, about 640 MB
#   .\scripts\setup-speech.ps1 -SkipPacks      # only the Kokoro languages
#
# Every download URL below was checked on 16 December 2026 (HTTP 200). The voices were synthesised and transcribed back
# on Linux (see docs/speech-samples/README.md); this script itself has NOT been run on Windows yet.
param([ValidateSet("tiny","base","small")][string]$Stt = "base", [switch]$SkipPacks)
$ErrorActionPreference = "Stop"
$tools = "C:\tools"; $models = "C:\models"; $packs = "C:\models\voice-packs"
New-Item -ItemType Directory -Force $tools, $models, $packs | Out-Null
$rel = "https://github.com/k2-fsa/sherpa-onnx/releases/download"
function Get-Archive($url, $destDir, $check) {
  if (Test-Path $check) { Write-Host "Already there: $check"; return }
  $file = Join-Path $destDir (Split-Path $url -Leaf)
  Write-Host "Downloading $url"
  Invoke-WebRequest -Uri $url -OutFile $file
  tar xf $file -C $destDir
  Remove-Item $file
}
$sherpa = "$tools\sherpa-onnx-v2.0.3-win-x64-shared-MD-Release"
Get-Archive "$rel/v2.0.3/sherpa-onnx-v2.0.3-win-x64-shared-MD-Release.tar.bz2" $tools $sherpa
Get-Archive "$rel/tts-models/kokoro-multi-lang-v1_0.tar.bz2" $models "$models\kokoro-multi-lang-v1_0"
Get-Archive "$rel/asr-models/sherpa-onnx-whisper-$Stt.tar.bz2" $models "$models\sherpa-onnx-whisper-$Stt"
if (-not $SkipPacks) {
  $voicePacks = @(
    "vits-piper-cs_CZ-jirka-medium"
    "vits-piper-da_DK-talesyntese-medium"
    "vits-piper-de_DE-kerstin-low"
    "vits-piper-de_DE-thorsten-medium"
    "vits-piper-fa_IR-amir-medium"
    "vits-piper-fi_FI-harri-medium"
    "vits-piper-hu_HU-anna-medium"
    "vits-piper-nl_NL-pim-medium"
    "vits-piper-no_NO-talesyntese-medium"
    "vits-piper-pl_PL-darkman-medium"
    "vits-piper-ro_RO-mihai-medium"
    "vits-piper-ru_RU-denis-medium"
    "vits-piper-sk_SK-lili-medium"
    "vits-piper-sl_SI-artur-medium"
    "vits-piper-sv_SE-nst-medium"
    "vits-piper-tr_TR-fettah-medium"
    "vits-piper-uk_UA-ukrainian_tts-medium"
    "vits-piper-vi_VN-vais1000-medium"
  )
  foreach ($p in $voicePacks) { Get-Archive "$rel/tts-models/$p.tar.bz2" $packs "$packs\$p" }
}

# espeak-ng turns text into sounds for every language except English. Install it if it is missing.
$espeak = @("C:\Program Files\eSpeak NG\espeak-ng.exe", "C:\Program Files (x86)\eSpeak NG\espeak-ng.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $espeak) {
  Write-Host "Installing espeak-ng (a Windows installer window may ask for permission)..."
  $msi = "$env:TEMP\espeak-ng.msi"
  Invoke-WebRequest -Uri "https://github.com/espeak-ng/espeak-ng/releases/download/1.52.0/espeak-ng.msi" -OutFile $msi
  Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /passive" -Wait
  $espeak = @("C:\Program Files\eSpeak NG\espeak-ng.exe", "C:\Program Files (x86)\eSpeak NG\espeak-ng.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}

# Write backend\.env lines (replacing older copies of the same keys; the rest of the file is kept).
$envFile = Join-Path (Split-Path $PSScriptRoot -Parent) "backend\.env"
$keys = @{ PODCLASS_TTS_MODEL_DIR = "$models\kokoro-multi-lang-v1_0"; PODCLASS_STT_MODEL_DIR = "$models\sherpa-onnx-whisper-$Stt" }
if (-not $SkipPacks) { $keys["PODCLASS_VOICE_PACKS_DIR"] = $packs }
if ($espeak) { $keys["PODCLASS_ESPEAK_PATH"] = $espeak } else { Write-Host "espeak-ng was not found: only English can be spoken until it is installed." }
$lines = @(); if (Test-Path $envFile) { $lines = Get-Content $envFile | Where-Object { $l = $_; -not ($keys.Keys | Where-Object { $l -match "^\s*#?\s*$_\s*=" }) } }
$lines += $keys.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }
Set-Content -Path $envFile -Value $lines -Encoding UTF8
Write-Host "`nWrote speech settings to $envFile"
Write-Host "`n=== Now rebuild the server WITH speech (one time) ==="
Write-Host "cd backend; cmake --preset dev -DPODCLASS_WITH_SHERPA=ON -DSHERPA_ONNX_ROOT=$sherpa; cmake --build --preset dev"
Write-Host "Then start everything with  .\scripts\run-dev.ps1"
