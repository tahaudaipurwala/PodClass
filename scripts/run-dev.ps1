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
# The streaming-call relay (Node) too: an old one would keep an old model/key.
Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*realtime*server.js*" } | ForEach-Object {
  Write-Host "Stopping the old live-call relay (process $($_.ProcessId))..."
  Stop-Process -Id $_.ProcessId -Force
}
# The C++ compiler needs the Visual Studio environment (INCLUDE/LIB). Load it if this is a plain PowerShell.
if (-not $NoBuild -and -not $env:INCLUDE) {
  $vsw = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
  $vs = if (Test-Path $vsw) { & $vsw -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath } else { $null }
  $dev = if ($vs) { Join-Path $vs "Common7\Tools\Launch-VsDevShell.ps1" } else { $null }
  if ($dev -and (Test-Path $dev)) {
    Write-Host "Loading the Visual Studio build environment..."
    & $dev -Arch amd64 -HostArch amd64 -SkipAutomaticLocation | Out-Null
  } else {
    Write-Host "Visual Studio C++ tools not found. Open 'Developer PowerShell for VS 2022' from the Start menu and run this again."; exit 1
  }
}
$sherpaDir = "C:\tools\sherpa-onnx-v2.0.3-win-x64-shared-MD-Release"
if (-not $env:SHERPA_ONNX_ROOT -and (Test-Path $sherpaDir)) { $env:SHERPA_ONNX_ROOT = $sherpaDir }
if (-not $NoBuild) {
  Write-Host "Building the backend (first time: several minutes; later: seconds)..."
  Push-Location "$root\backend"
  $sherpaArgs = if ($env:SHERPA_ONNX_ROOT) { @("-DPODCLASS_WITH_SHERPA=ON", "-DSHERPA_ONNX_ROOT=$($env:SHERPA_ONNX_ROOT)") } else { @() }
  $cache = "build\dev\CMakeCache.txt"
  $needCfg = -not (Test-Path $cache) -or ($sherpaArgs.Count -gt 0 -and -not (Select-String -Path $cache -Pattern "PODCLASS_WITH_SHERPA:BOOL=ON" -Quiet))
  if ($needCfg) { cmake --preset dev @sherpaArgs; if ($LASTEXITCODE -ne 0) { Pop-Location; Write-Host "cmake configure failed (see above)"; exit 1 } }
  cmake --build --preset dev
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { Write-Host "`nThe build FAILED, so the server was not started. Copy the first 'error' lines above and send them to Claude."; exit 1 }
}
if (-not (Test-Path $exe)) { Write-Host "Missing $exe : build the backend first."; exit 1 }

$sherpa = $env:SHERPA_ONNX_ROOT
# A speech-enabled build needs sherpa-onnx's DLLs next to the server program. Copy them there, wherever the unpacked
# folder keeps them, so the server also starts when it is launched by hand ("sherpa-onnx-c-api.dll was not found").
if ($sherpa -and (Test-Path $sherpa)) {
  $dll = Get-ChildItem $sherpa -Recurse -Filter "sherpa-onnx-c-api.dll" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($dll) { Copy-Item (Join-Path $dll.DirectoryName "*.dll") (Join-Path $root "backend\build\dev") -Force }
  else { Write-Host "The speech library (sherpa-onnx-c-api.dll) is not under $sherpa. Run .\scripts\setup-speech.ps1 to download it." }
}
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
} catch {
  $code = try { [int]$_.Exception.Response.StatusCode } catch { 0 }
  if ($code -eq 401) { Write-Host "Backend is up. Sign-in is required, so the language list is not checked here (that is normal)." }
  else { Write-Host "Backend answered, but it is OLD (no language list). Close every podclass_server window and run this again." }
}
# Streaming live call: a small Node relay that holds the Gemini key (read from backend\.env) and talks to Gemini Live.
$rt = Join-Path $root "realtime"
if (Test-Path $rt) {
  Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$rt'; if (-not (Test-Path node_modules)) { npm install }; node server.js"
  Write-Host "Live-call relay starting (its window says whether the Gemini key was found)."
}
Set-Location "$root\frontend"
if (-not (Test-Path node_modules)) { npm install }
npm run dev
