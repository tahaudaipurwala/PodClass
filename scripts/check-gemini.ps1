# Checks your Gemini key from this computer, independent of PodClass.
# Usage (PowerShell, repo root):  .\scripts\check-gemini.ps1
# Reads GEMINI_API_KEY (and PODCLASS_GEMINI_MODEL) from backend\.env. Never prints the key.
$ErrorActionPreference = "Stop"
$envFile = Join-Path $PSScriptRoot "..\backend\.env"
if (-not (Test-Path $envFile)) { Write-Host "backend\.env not found"; exit 1 }
$vars = @{}
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$' -and -not $_.TrimStart().StartsWith('#')) { $vars[$Matches[1]] = $Matches[2].Trim('"').Trim("'") }
}
$key = $vars["GEMINI_API_KEY"]
if (-not $key) { Write-Host "GEMINI_API_KEY is empty in backend\.env"; exit 1 }
$model = if ($vars["PODCLASS_GEMINI_MODEL"]) { $vars["PODCLASS_GEMINI_MODEL"] } else { "gemini-3.8-flash" }
Write-Host ("Key starts with '{0}...' length {1}; model {2}" -f $key.Substring(0,[Math]::Min(3,$key.Length)), $key.Length, $model)
$h = @{ "x-goog-api-key" = $key }
$base = "https://generativelanguage.googleapis.com/v1beta"

Write-Host "`n[1] List models (tests key + network)"
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $r = Invoke-RestMethod -Uri "$base/models?pageSize=100" -Headers $h -TimeoutSec 30
  Write-Host ("OK in {0} ms. Flash models you can use:" -f $sw.ElapsedMilliseconds)
  $r.models | Where-Object { $_.name -like "*flash*" -and $_.supportedGenerationMethods -contains "generateContent" } | ForEach-Object { "  " + $_.name.Replace("models/","") }
  Write-Host "Speech (TTS) models:"
  $r.models | Where-Object { $_.name -like "*tts*" } | ForEach-Object { "  " + $_.name.Replace("models/","") }
  $names = $r.models | ForEach-Object { $_.name.Replace("models/","") }
  foreach ($m in @($model, "gemini-3.8-flash-lite", "gemini-3.5-flash")) { if ($names -notcontains $m) { Write-Host "  note: '$m' is NOT in your list (PodClass skips a missing model)" } }
} catch { Write-Host ("FAILED after {0} ms: {1}" -f $sw.ElapsedMilliseconds, $_.Exception.Message); if ($_.ErrorDetails) { Write-Host $_.ErrorDetails.Message } }

Write-Host "`n[2] Tiny generateContent with $model"
$body = '{"contents":[{"parts":[{"text":"Say hello in five words."}]}]}'
$sw.Restart()
try {
  $r = Invoke-RestMethod -Method Post -Uri "$base/models/${model}:generateContent" -Headers $h -ContentType "application/json" -Body $body -TimeoutSec 120
  Write-Host ("OK in {0} ms: {1}" -f $sw.ElapsedMilliseconds, $r.candidates[0].content.parts[0].text)
} catch { Write-Host ("FAILED after {0} ms: {1}" -f $sw.ElapsedMilliseconds, $_.Exception.Message); if ($_.ErrorDetails) { Write-Host $_.ErrorDetails.Message } }

Write-Host "`n[3] Cloud voice (Japanese sentence, Kore) - this is what PodClass uses for ja/zh/ko/ar/..."
$ttsModel = if ($vars["PODCLASS_GEMINI_TTS_MODEL"]) { $vars["PODCLASS_GEMINI_TTS_MODEL"] } else { "gemini-3.8-flash-tts" }
$jp = -join ([char[]]@(0x3053,0x3093,0x306B,0x3061,0x306F,0x3002,0x4ECA,0x65E5,0x306F,0x4E00,0x7DD2,0x306B,0x52C9,0x5F37,0x3057,0x307E,0x3057,0x3087,0x3046,0x3002))
$tb = @{ model = $ttsModel; input = @(@{ type = "user_input"; content = @(@{ type = "text"; text = $jp }) }); response_format = @{ type = "audio" }; generation_config = @{ speech_config = @(@{ voice = "Kore" }) } } | ConvertTo-Json -Depth 10
$sw.Restart()
try {
  $r = Invoke-RestMethod -Method Post -Uri "$base/interactions" -Headers $h -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($tb)) -TimeoutSec 120
  $audio = $null
  foreach ($s in $r.steps) { foreach ($c in $s.content) { if ($c.type -eq "audio") { $audio = $c.data } } }
  if ($audio) { Write-Host ("OK in {0} ms: got {1} KB of audio (model {2})" -f $sw.ElapsedMilliseconds, [int]($audio.Length * 3 / 4 / 1024), $ttsModel) }
  else { Write-Host "Reply had no audio. Top-level fields: $(($r | Get-Member -MemberType NoteProperty).Name -join ', ')" }
} catch { Write-Host ("FAILED after {0} ms: {1}" -f $sw.ElapsedMilliseconds, $_.Exception.Message); if ($_.ErrorDetails) { Write-Host $_.ErrorDetails.Message } }

Write-Host "`nPaste everything above back to me (the key is never printed)."
