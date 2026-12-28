# Tries a mail account by sending one message to it, and keeps the settings if that worked.
# SpotWork does not use them until they are copied into spotwork-backend\.env.
$toolchain = "$env:LOCALAPPDATA\spotwork-toolchain\node"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $env:PATH = "$toolchain;$env:PATH" }
Write-Host "`nYour mail provider lists these under 'outgoing mail' or 'SMTP'.`n"
$env:MAIL_HOST = (Read-Host 'Outgoing server, such as mail.yourcompany.com').Trim()
$port = (Read-Host 'Port (press Enter for 465)').Trim()
$env:MAIL_PORT = if ($port) { $port } else { '465' }
$env:MAIL_ADDRESS = (Read-Host 'Full email address to send from').Trim()
$secret = Read-Host 'Password of that mailbox (nothing is shown while you type)' -AsSecureString
$env:MAIL_PASSWORD = (New-Object System.Net.NetworkCredential('', $secret)).Password
try { node "$PSScriptRoot\set-mail.mjs" } finally { $env:MAIL_PASSWORD = $null }
