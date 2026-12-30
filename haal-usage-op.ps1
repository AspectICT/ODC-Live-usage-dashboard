# Haalt een voorbeeldrespons op van de OutSystems ODC Subscription API (alleen GET-aanvragen).
# Client secret en token worden niet opgeslagen; alleen de JSON-respons komt naast dit script te staan.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$domain = (Read-Host 'ODC Portal domein (bijv. jouwbedrijf.outsystems.dev)').Trim() -replace '^https?://', '' -replace '/.*$', ''
$clientId = (Read-Host 'Client ID').Trim()
$secure = Read-Host 'Client secret' -AsSecureString
$secret = (New-Object System.Net.NetworkCredential('', $secure)).Password

$discovery = Invoke-RestMethod "https://$domain/identity/.well-known/openid-configuration"
$token = Invoke-RestMethod -Method Post -Uri $discovery.token_endpoint -ContentType 'application/x-www-form-urlencoded' -Body @{
    grant_type    = 'client_credentials'
    client_id     = $clientId
    client_secret = $secret
}
$headers = @{ Authorization = "Bearer $($token.access_token)" }
Write-Host 'Token ontvangen.' -ForegroundColor Green

$envKey = (Read-Host 'Environment key (leeg laten om de omgevingen op te zoeken)').Trim()
if (-not $envKey) {
    # Pad volgens een blogartikel en apis.io, niet bevestigd in de officiele documentatie.
    $file = Join-Path $PSScriptRoot 'environments.json'
    foreach ($version in 'v2', 'v1') {
        try {
            Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri "https://$domain/api/portfolios/$version/environments" -OutFile $file
            Write-Host (Get-Content $file -Raw -Encoding UTF8)
            break
        } catch {
            Write-Warning "Omgevingen opzoeken via $version lukte niet: $($_.Exception.Message)"
        }
    }
    $envKey = (Read-Host 'Environment key').Trim()
}
if (-not $envKey) { throw 'Geen environment key opgegeven.' }

$out = Join-Path $PSScriptRoot 'usage-by-asset.json'
$url = "https://$domain/api/subscription/v1/environments/$([uri]::EscapeDataString($envKey))/entitlements/usage/by-asset"
try {
    Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri $url -OutFile $out
} catch {
    Write-Warning "Aanvraag mislukt: $($_.Exception.Message)"
    Write-Warning 'Bij 403: geef de API-client voor deze stage de rechten "View stage" en "View subscription".'
    exit 1
}
Write-Host "Opgeslagen in $out" -ForegroundColor Green
