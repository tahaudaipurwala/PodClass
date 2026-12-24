# Saves an API key into backend\.env without ever showing it or putting it in your shell history.
# Usage (PowerShell, repo root):
#   .\scripts\set-key.ps1 groq        # Groq   (free, very fast)  -> GROQ_API_KEY
#   .\scripts\set-key.ps1 gemini      # Google Gemini             -> GEMINI_API_KEY
#   .\scripts\set-key.ps1 claude      # Anthropic Claude          -> ANTHROPIC_API_KEY
#   .\scripts\set-key.ps1 openai      # OpenAI                    -> OPENAI_API_KEY
#   .\scripts\set-key.ps1 ollama      # Ollama on this PC (no key) -> PODCLASS_LOCAL_LLM_URL
# Give two or more and PodClass fails over between them by itself. Restart the server afterwards.
param([Parameter(Position = 0)][ValidateSet("groq", "gemini", "claude", "openai", "ollama", "")][string]$Provider = "")
$ErrorActionPreference = "Stop"
$envFile = Join-Path $PSScriptRoot "..\backend\.env"
if (-not (Test-Path $envFile)) {
  $example = Join-Path $PSScriptRoot "..\backend\.env.example"
  if (Test-Path $example) { Copy-Item $example $envFile } else { New-Item -ItemType File -Path $envFile | Out-Null }
}
if ($Provider -eq "") { $Provider = (Read-Host "Which one? groq / gemini / claude / openai / ollama").Trim().ToLower() }
$map = @{ groq = "GROQ_API_KEY"; gemini = "GEMINI_API_KEY"; claude = "ANTHROPIC_API_KEY"; openai = "OPENAI_API_KEY" }

function Set-EnvLine([string]$Name, [string]$Value) {
  $lines = @(Get-Content $envFile)
  $found = $false
  $out = foreach ($l in $lines) {
    if ($l -match "^\s*#?\s*$([regex]::Escape($Name))\s*=" -and -not $found) { $found = $true; "$Name=$Value" } else { $l }
  }
  if (-not $found) { $out = @($out) + "$Name=$Value" }
  Set-Content -Path $envFile -Value $out -Encoding UTF8
}

if ($Provider -eq "ollama") {
  $url = Read-Host "Ollama address (press Enter for http://127.0.0.1:11434/v1)"
  if (-not $url) { $url = "http://127.0.0.1:11434/v1" }
  $model = Read-Host "Model name (press Enter for llama3.2)"
  if (-not $model) { $model = "llama3.2" }
  Set-EnvLine "PODCLASS_LOCAL_LLM_URL" $url
  Set-EnvLine "PODCLASS_LOCAL_LLM_MODEL" $model
  Write-Host "Saved. Make sure Ollama is running:  ollama serve   and   ollama pull $model"
} else {
  $secure = Read-Host "Paste your $Provider key (it will not show)" -AsSecureString
  $key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
  if (-not $key) { Write-Host "Nothing entered. Nothing changed."; exit 1 }
  Set-EnvLine $map[$Provider] $key
  Write-Host ("Saved {0} ({1} characters) in backend\.env. The file is ignored by Git, so it is never uploaded." -f $map[$Provider], $key.Length)
}
Write-Host "Now restart the server:  .\scripts\run-dev.ps1   (Settings will show every provider as Ready)."
