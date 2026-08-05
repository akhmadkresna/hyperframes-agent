# Setup whisper.cpp CUDA (prebuilt) + Chrome headless for HyperFrames on Windows native.
# Run from repo root in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts/setup-windows.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Tools = Join-Path $Root "tools"
$WhisperDir = Join-Path $Tools "whisper"
$Zip = Join-Path $Tools "whisper-cublas-12.4.0-bin-x64.zip"
$Url = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.1/whisper-cublas-12.4.0-bin-x64.zip"

New-Item -ItemType Directory -Force -Path $Tools, $WhisperDir | Out-Null

if (-not (Test-Path (Join-Path $WhisperDir "*whisper*.exe") -PathType Leaf) -and
    -not (Get-ChildItem $WhisperDir -Recurse -Filter "whisper-cli.exe" -ErrorAction SilentlyContinue)) {
  if (-not (Test-Path $Zip) -or (Get-Item $Zip).Length -lt 1MB) {
    Write-Host "Downloading whisper.cpp CUDA 12.4 prebuild (~650MB)..."
    curl.exe -L --retry 5 -o $Zip $Url
  }
  Write-Host "Extracting..."
  Expand-Archive -Path $Zip -DestinationPath $WhisperDir -Force
}

Write-Host "Ensuring Chrome Headless Shell..."
npx hyperframes browser ensure

Write-Host "Wiring env..."
node (Join-Path $PSScriptRoot "setup-windows.mjs") --persist

Write-Host ""
Write-Host "Open a NEW PowerShell so User PATH/env refresh, then:"
Write-Host "  npx hyperframes doctor"
Write-Host "  npx hyperframes browser path"
