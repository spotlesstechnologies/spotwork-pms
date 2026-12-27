# Runs SpotWork on this computer. Pass -E2E for the disposable test stack.
# Source is mirrored out of OneDrive first; run scripts\sync.ps1 after an edit
# while this is running to send changes to the live servers.
param([switch]$E2E)
$toolchain = "$env:LOCALAPPDATA\spotwork-toolchain"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (-not (Test-Path "$toolchain\node\node.exe")) { throw 'Install Node.js 24 LTS from https://nodejs.org first.' }
  $env:PATH = "$toolchain\node;$env:PATH"
}
$dev = & "$PSScriptRoot\sync.ps1"
if ($E2E) { node "$dev\scripts\dev.mjs" --e2e } else { node "$dev\scripts\dev.mjs" }
