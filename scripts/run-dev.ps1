# Rebuilds and starts the PodClass backend and the web app together. Usage (repo root, Developer PowerShell):
#   .\scripts\run-dev.ps1              # rebuild (fast when nothing changed), stop any OLD server, start both
#   .\scripts\run-dev.ps1 -NoBuild     # skip the rebuild
#
# Why it rebuilds and stops the old server: "no such endpoint" on the Agent/Settings pages means an OLD
# podclass_server.exe is still running while the web page is new. This script makes that impossible.
param([switch]$NoBuild)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root "backend\build\dev\podclass_server.exe"

Get-Process podclass_server -ErrorAction SilentlyContinue | ForEach-Object {
  Write-Host "Stopping the old server (process $($_.Id))..."
  Stop-Process -Id $_.Id -Force
}
if (-not $NoBuild) {
  Write-Host "Building the backend (first time: several minutes; later: seconds)..."
  Push-Location "$root\backend"
  if (-not (Test-Path "build\dev")) { cmake --preset dev; if ($LASTEXITCODE -ne 0) { Pop-Location; Write-Host "cmake configure failed (see above)"; exit 1 } }
  cmake --build --preset dev
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { Write-Host "`nThe build FAILED, so the server was not started. Copy the first 'error' lines above and send them to Claude."; exit 1 }
}
if (-not (Test-Path $exe)) { Write-Host "Missing $exe : build the backend first."; exit 1 }

$sherpa = $env:SHERPA_ONNX_ROOT
$pathAdd = if ($sherpa) { "`$env:PATH += ';$sherpa\lib'; " } else { "" }
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\backend'; $pathAdd .\build\dev\podclass_server.exe --port 8080"
$up = $false
for ($i = 0; $i -lt 30 -and -not $up; $i++) {
  Start-Sleep -Seconds 1
  try { $null = Invoke-RestMethod http://127.0.0.1:8080/api/v1/health -TimeoutSec 3; $up = $true } catch {}
}
if (-not $up) { Write-Host "The backend did not answer in 30 s; read its window for the reason."; exit 1 }
try {
  $langs = (Invoke-RestMethod http://127.0.0.1:8080/api/v1/languages -TimeoutSec 5).languages
  $speak = ($langs | Where-Object { $_.speech } | ForEach-Object { $_.code }) -join ", "
  Write-Host "Backend is up and current. $($langs.Count) languages; spoken: $(if ($speak) { $speak } else { '(none - run scripts\setup-speech.ps1)' })"
} catch { Write-Host "Backend answered, but it is OLD (no language list). Close every podclass_server window and run this again." }
Set-Location "$root\frontend"
if (-not (Test-Path node_modules)) { npm install }
npm run dev
