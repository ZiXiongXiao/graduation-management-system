# Export micro_grad_app19 for Docker auto-restore
param(
    [string]$Uri = "mongodb://127.0.0.1:27017",
    [string]$Db = "micro_grad_app19",
    [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not $OutDir) {
    $OutDir = Join-Path $Root "docker-deploy\mongo-seed"
}

$mongodump = Get-Command mongodump -ErrorAction SilentlyContinue
if (-not $mongodump) {
    Write-Error "mongodump not found. Install MongoDB Database Tools and add to PATH."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$dest = Join-Path $OutDir $Db
if (Test-Path $dest) {
    Write-Host "Removing old export: $dest"
    Remove-Item -Recurse -Force $dest
}

Write-Host "mongodump --uri=$Uri --db=$Db --out=$OutDir"
& mongodump --uri=$Uri --db=$Db --out=$OutDir
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Done. Seed: $dest"
Write-Host "Next (project root):"
Write-Host '  copy docker-deploy\.env.docker.example docker-deploy\.env.docker'
Write-Host '  docker compose up -d --build'
