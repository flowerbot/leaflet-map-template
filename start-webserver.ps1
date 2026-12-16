# Generic Leaflet Map - Local Development Server

# Default: localhost only
$env:HOST = "127.0.0.1"
$env:PORT = "3002"

Set-Location $PSScriptRoot

# Store feedback outside the repository
$env:FEEDBACK_FILE = "path_to_feedback_file.csv"

# Display available network IP addresses
Write-Host ""
Write-Host "Available IPv4 addresses:"

Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object {
        $_.IPAddress -ne "127.0.0.1" -and
        $_.IPAddress -notlike "169.254.*"
    } |
    Select-Object InterfaceAlias, IPAddress |
    Format-Table -AutoSize

Write-Host "Local URL: http://localhost:$env:PORT/"
Write-Host ""

# To share on your local network:
# 1. Identify the appropriate IPv4 address above.
# 2. Change HOST to that address, or use "0.0.0.0".
# 3. Restart this script.
# 4. Other devices can connect using http://YOUR-IP:3002/
#
# Windows Firewall must permit inbound connections on port 3002.
# Use only on a trusted network.

node server.js