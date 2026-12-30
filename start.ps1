# Start het dashboard met bewaarde aanmeldgegevens.
# Het client secret wordt versleuteld met Windows DPAPI: alleen jouw account op deze pc kan het lezen.
#   start.ps1          starten (vraagt de gegevens alleen de eerste keer)
#   start.ps1 -Reset   gegevens opnieuw invoeren, bijvoorbeeld na een nieuw secret
param(
    [switch]$Reset,
    [string]$ConfigPath = (Join-Path $HOME '.odc-dashboard.xml')
)
$ErrorActionPreference = 'Stop'

if ($Reset -or -not (Test-Path $ConfigPath)) {
    $domain = (Read-Host 'ODC Portal domein').Trim()
    $clientId = (Read-Host 'Client ID').Trim()
    $secret = Read-Host 'Client secret' -AsSecureString
    [pscustomobject]@{
        Domain     = $domain
        Credential = New-Object System.Management.Automation.PSCredential($clientId, $secret)
    } | Export-Clixml -Path $ConfigPath
    Write-Host "Bewaard in $ConfigPath" -ForegroundColor Green
}

$config = Import-Clixml -Path $ConfigPath
try {
    $env:ODC_DOMAIN = $config.Domain
    $env:ODC_CLIENT_ID = $config.Credential.UserName
    $env:ODC_CLIENT_SECRET = $config.Credential.GetNetworkCredential().Password
    # Laat Node de Windows-certificaten vertrouwen (nodig bij netwerken of virusscanners die TLS inspecteren).
    $env:NODE_USE_SYSTEM_CA = '1'
    node (Join-Path $PSScriptRoot 'server.mjs')
    if ($LASTEXITCODE -eq 1) { Write-Warning 'Kloppen de gegevens niet meer? Start dan met -Reset.' }
} finally {
    Remove-Item Env:ODC_DOMAIN, Env:ODC_CLIENT_ID, Env:ODC_CLIENT_SECRET -ErrorAction SilentlyContinue
}
