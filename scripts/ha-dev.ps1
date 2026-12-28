<#
.SYNOPSIS
    Manage the local Docker-based Home Assistant dev/testing instance for HA Flower Management.

.DESCRIPTION
    Mounts custom_components/flower_management directly into a local Home Assistant container
    so backend Python and frontend JS/CSS changes can be tested without cutting a release.

.EXAMPLE
    .\scripts\ha-dev.ps1 up
    .\scripts\ha-dev.ps1 watch
    .\scripts\ha-dev.ps1 restart
    .\scripts\ha-dev.ps1 logs -Filter
    .\scripts\ha-dev.ps1 reset -Force
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet("up", "start", "down", "stop", "restart", "logs", "reset", "watch", "status")]
    [string]$Action = "status",

    [switch]$Filter,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ComposeFile = Join-Path $RepoRoot "dev\ha\docker-compose.yml"
$SeedConfig = Join-Path $RepoRoot "dev\ha\configuration.yaml"
$DevConfigDir = Join-Path $RepoRoot ".ha-dev\config"
$DevConfigFile = Join-Path $DevConfigDir "configuration.yaml"
$FrontendBundle = Join-Path $RepoRoot "custom_components\flower_management\frontend\flower-management-panel.js"
$Port = if ($env:HA_DEV_PORT) { $env:HA_DEV_PORT } else { "8123" }

function Get-LanIPv4 {
    try {
        $addrs = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object {
                $_.IPAddress -notlike "127.*" -and
                $_.IPAddress -notlike "169.254.*" -and
                $_.InterfaceAlias -notmatch "vEthernet|WSL|Docker|Loopback" -and
                $_.PrefixOrigin -in @("Dhcp", "Manual")
            } |
            Sort-Object -Property InterfaceMetric
        if ($addrs) {
            return $addrs[0].IPAddress
        }
    }
    catch {
        # Fall back gracefully if Get-NetIPAddress is unavailable
    }
    return $null
}

function Assert-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker CLI was not found on PATH. Please install and start Docker Desktop."
    }
    $null = docker info 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Docker daemon is not reachable. Please make sure Docker Desktop is running."
    }
}

function Initialize-DevConfig {
    if (-not (Test-Path $DevConfigDir)) {
        New-Item -ItemType Directory -Path $DevConfigDir -Force | Out-Null
    }
    if (-not (Test-Path $DevConfigFile)) {
        Copy-Item -Path $SeedConfig -Destination $DevConfigFile -Force
        Write-Host "Seeded $DevConfigFile from dev/ha/configuration.yaml" -ForegroundColor Cyan
    }
}

function Ensure-FrontendBundle {
    if (-not (Test-Path $FrontendBundle)) {
        Write-Host "Frontend bundle missing; running pnpm --dir frontend run build..." -ForegroundColor Yellow
        & pnpm --dir (Join-Path $RepoRoot "frontend") run build
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend build failed."
        }
    }
}

function Show-Urls {
    Write-Host ""
    Write-Host "Home Assistant Dev URLs:" -ForegroundColor Green
    Write-Host "  Local:       http://localhost:$Port"
    $lanIp = Get-LanIPv4
    if ($lanIp) {
        Write-Host "  Phone / LAN: http://${lanIp}:$Port"
    }
    Write-Host ""
}

switch ($Action) {
    { $_ -in @("up", "start") } {
        Assert-Docker
        Initialize-DevConfig
        Ensure-FrontendBundle
        & docker compose -f $ComposeFile up -d
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Show-Urls
        Write-Host "Tip: Run '.\scripts\ha-dev.ps1 logs' to watch startup, or '.\scripts\ha-dev.ps1 watch' for live frontend rebuilds." -ForegroundColor DarkGray
    }

    { $_ -in @("down", "stop") } {
        Assert-Docker
        & docker compose -f $ComposeFile down
        exit $LASTEXITCODE
    }

    "restart" {
        Assert-Docker
        & docker compose -f $ComposeFile restart
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Show-Urls
    }

    "logs" {
        Assert-Docker
        if ($Filter) {
            & docker compose -f $ComposeFile logs -f --tail=150 | Select-String -Pattern "flower_management|ERROR|WARNING"
        }
        else {
            & docker compose -f $ComposeFile logs -f --tail=150
        }
    }

    "reset" {
        Assert-Docker
        if (-not $Force) {
            $confirm = Read-Host "This deletes .ha-dev/config (local HA DB, users, and test floorplans). Continue? [y/N]"
            if ($confirm -notin @("y", "Y", "yes", "YES")) {
                Write-Host "Aborted."
                exit 0
            }
        }
        & docker compose -f $ComposeFile down
        if (Test-Path $DevConfigDir) {
            Remove-Item -Path $DevConfigDir -Recurse -Force
        }
        Initialize-DevConfig
        Ensure-FrontendBundle
        & docker compose -f $ComposeFile up -d
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Show-Urls
    }

    "watch" {
        Write-Host "Starting Vite watch build -> custom_components/flower_management/frontend/flower-management-panel.js" -ForegroundColor Cyan
        Write-Host "Tip: Keep DevTools 'Disable cache' enabled and reload the HA browser tab after each rebuild." -ForegroundColor DarkGray
        & pnpm --dir (Join-Path $RepoRoot "frontend") run build:watch
        exit $LASTEXITCODE
    }

    "status" {
        Assert-Docker
        & docker compose -f $ComposeFile ps
        Show-Urls
    }
}
