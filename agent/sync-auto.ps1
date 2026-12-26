param(
    [switch]$Full
)

$ErrorActionPreference = "Stop"

$agentDir = $PSScriptRoot

$python = Join-Path $env:LOCALAPPDATA `
    "Programs\Python\Python311\python.exe"

if (!(Test-Path $python)) {

    $python = (Get-Command python).Source

}

$stage = Join-Path $env:TEMP `
    ("nlt-sync-" + [guid]::NewGuid().ToString())

$logDir = Join-Path $env:LOCALAPPDATA `
    "NLTAgent\logs"

New-Item -ItemType Directory `
    -Path $logDir -Force | Out-Null

$logFile = Join-Path $logDir `
    ("sync-" + (Get-Date -Format "yyyy-MM-dd-HHmmss") + ".log")

Start-Transcript -Path $logFile

try {

    Set-Location $agentDir

    Write-Host "===================================="
    Write-Host "NO LIMITS TRAVELS BY EYA"
    Write-Host "MISE A JOUR AUTOMATIQUE"
    Write-Host "===================================="

    Write-Host "ETAPE 1 : Collecte des donnees"

    if ($Full) {

        & $python agent.py --all --delay 5 --out $stage

    } else {

        & $python agent.py --limit 5 --delay 3 --out $stage

    }

    if ($LASTEXITCODE -ne 0) {

        throw "Erreur pendant la collecte."

    }

    $jsonFile = Join-Path $stage "hotels.json"

    if (!(Test-Path $jsonFile)) {

        throw "Aucune nouvelle donnee collectee."

    }

    $data = Get-Content $jsonFile `
        -Raw -Encoding UTF8 | ConvertFrom-Json

    if (!$data.hotels -or $data.hotels.Count -eq 0) {

        throw "La collecte ne contient aucun hotel."

    }

    Write-Host "Hotels collectes :" $data.hotels.Count
    Write-Host "Offres collectees :" $data.offers.Count

    $outputDir = Join-Path $agentDir "output"

    New-Item -ItemType Directory `
        -Path $outputDir -Force | Out-Null

    Copy-Item (Join-Path $stage "*") `
        -Destination $outputDir -Force

    Write-Host "ETAPE 2 : Synchronisation Supabase"

    & $python sync_supabase.py

    if ($LASTEXITCODE -ne 0) {

        throw "Erreur de synchronisation Supabase."

    }

    Write-Host "===================================="
    Write-Host "MISE A JOUR TERMINEE AVEC SUCCES"
    Write-Host (Get-Date)
    Write-Host "===================================="

} catch {

    Write-Host "ERREUR : $($_.Exception.Message)"

    exit 1

} finally {

    if (Test-Path $stage) {

        Remove-Item $stage -Recurse -Force

    }

    Stop-Transcript | Out-Null

}