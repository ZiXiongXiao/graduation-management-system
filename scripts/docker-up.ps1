# One-shot: ensure .env.docker then docker compose up -d --build
param(
    [switch]$ForceRestore
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root

$envDocker = Join-Path $Root "docker-deploy\.env.docker"
$envExample = Join-Path $Root "docker-deploy\.env.docker.example"
if (-not (Test-Path $envDocker)) {
    Copy-Item $envExample $envDocker
    Write-Host "Created docker-deploy\.env.docker"
}

$seed = Join-Path $Root "docker-deploy\mongo-seed\micro_grad_app19"
if (-not (Test-Path $seed)) {
    Write-Warning "No seed at docker-deploy\mongo-seed\micro_grad_app19 - Mongo will start empty."
    Write-Warning "On the machine with data, run: .\scripts\docker-dump-db.ps1"
}

if ($ForceRestore) {
    $env:MONGO_FORCE_RESTORE = "1"
}

Write-Host "docker compose up -d --build"
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$port = "6019"
if (Test-Path $envDocker) {
    foreach ($line in Get-Content $envDocker) {
        if ($line -match '^\s*PORT\s*=\s*(\d+)') { $port = $Matches[1]; break }
    }
}

Write-Host ""
Write-Host "Open: http://127.0.0.1:${port}"
Write-Host "Logs: docker compose logs -f app"
