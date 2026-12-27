# Mirrors the source tree to a folder outside OneDrive, where dependencies are
# installed and builds run. The repository folder stays the source of truth.
param([string]$Dev = "$env:LOCALAPPDATA\spotwork-dev")
$repo = Split-Path $PSScriptRoot -Parent
# /XD and /XF names are excluded on both sides, so installed modules, build
# output and local environment files in the mirror survive /MIR.
robocopy $repo $Dev /MIR /XD node_modules .next dist generated .local .git test-results playwright-report /XF .env .env.local next-env.d.ts *.tsbuildinfo /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with code $LASTEXITCODE" }
$global:LASTEXITCODE = 0
$Dev
