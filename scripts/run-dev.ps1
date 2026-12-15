# Starts the PodClass backend and the web app together. Usage (repo root, Developer PowerShell):
#   .\scripts\run-dev.ps1
# Opens the backend in its own window so you can see its log, then runs the frontend here.
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root "backend\build\dev\podclass_server.exe"
if (-not (Test-Path $exe)) { Write-Host "Build the backend first:  cd backend; cmake --preset dev; cmake --build --preset dev"; exit 1 }
$sherpa = $env:SHERPA_ONNX_ROOT
$pathAdd = if ($sherpa) { "`$env:PATH += ';$sherpa\lib'; " } else { "" }
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\backend'; $pathAdd .\build\dev\podclass_server.exe --port 8080"
Start-Sleep -Seconds 2
try { $s = Invoke-RestMethod http://127.0.0.1:8080/api/v1/health -TimeoutSec 5; Write-Host "Backend answered: $($s | ConvertTo-Json -Compress)" } catch { Write-Host "Backend not answering yet; look at its window for the reason." }
Set-Location "$root\frontend"
npm run dev
