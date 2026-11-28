param(
    [switch]$SkipIndex,
    [switch]$SkipRepos,
    [switch]$SkipDocs,
    [switch]$SkipPlaywright,
    [switch]$Http
)

$ErrorActionPreference = "Stop"
$RepoRoot = $PSScriptRoot
$env:SBOX_SETUP_BOOTSTRAPPING = "1"

function Refresh-Path {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @($machinePath, $userPath) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    $env:PATH = ($parts -join ";")
}

function Test-CommandExists {
    param([Parameter(Mandatory = $true)][string]$Command)
    return $null -ne (Get-Command $Command -ErrorAction SilentlyContinue)
}

function Test-DotNet10Sdk {
    if (-not (Test-CommandExists "dotnet")) {
        return $false
    }
    try {
        $sdks = & dotnet --list-sdks 2>$null
        return ($sdks | Where-Object { $_ -match "^10\." }).Count -gt 0
    } catch {
        return $false
    }
}

function Ensure-Tool {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Command,
        [Parameter(Mandatory = $true)][string]$WingetId,
        [Parameter(Mandatory = $true)][string]$ManualUrl,
        [scriptblock]$CheckFn
    )

    $isInstalled = if ($CheckFn) { & $CheckFn } else { Test-CommandExists $Command }
    if ($isInstalled) {
        Write-Host "  [ok] $Name" -ForegroundColor Green
        return
    }

    Write-Host "  [missing] $Name - attempting auto-install via winget ($WingetId)..." -ForegroundColor Yellow

    if (-not (Test-CommandExists "winget")) {
        throw "$Name is required, and 'winget' was not found on PATH. Please install $Name manually from $ManualUrl and re-run this script."
    }

    & winget install --id $WingetId -e --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to install $Name via winget (exit code $LASTEXITCODE). Please install it manually from $ManualUrl and re-run this script."
    }

    Refresh-Path

    $nowInstalled = if ($CheckFn) { & $CheckFn } else { Test-CommandExists $Command }
    if (-not $nowInstalled) {
        throw "$Name was installed, but '$Command' is still not available in the current shell. Open a new terminal and re-run this script (or install manually from $ManualUrl)."
    }

    Write-Host "  [installed] $Name" -ForegroundColor Green
}

function Invoke-Step {
    param(
        [Parameter(Mandatory = $true)][string]$Description,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Host ""
    Write-Host "==> $Description" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Step '$Description' failed with exit code $LASTEXITCODE."
    }
}

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  sbox-knowledge-mcp Windows Auto-Install & Setup   " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "==> Checking prerequisites..." -ForegroundColor Cyan

Ensure-Tool `
    -Name "Node.js LTS" `
    -Command "node" `
    -WingetId "OpenJS.NodeJS.LTS" `
    -ManualUrl "https://nodejs.org/"

if (-not (Test-CommandExists "npm")) {
    throw "Node.js was found, but 'npm' is not available on PATH. Please check your Node.js installation."
}

if (-not ($SkipRepos -and $SkipDocs)) {
    Ensure-Tool `
        -Name "Git" `
        -Command "git" `
        -WingetId "Git.Git" `
        -ManualUrl "https://git-scm.com/downloads/win"
}

if (-not $SkipIndex) {
    Ensure-Tool `
        -Name ".NET 10 SDK" `
        -Command "dotnet" `
        -WingetId "Microsoft.DotNet.SDK.10" `
        -ManualUrl "https://dotnet.microsoft.com/download/dotnet/10.0" `
        -CheckFn { Test-DotNet10Sdk }
}

Push-Location $RepoRoot
try {
    Invoke-Step "Installing npm dependencies" {
        & npm install
    }

    if (-not $SkipPlaywright) {
        Invoke-Step "Installing Playwright Chromium browser" {
            & npx playwright install chromium
        }
    }

    $setupArgs = @()
    if ($SkipIndex) { $setupArgs += "--skip-index" }
    if ($SkipRepos) { $setupArgs += "--skip-repos" }
    if ($SkipDocs)  { $setupArgs += "--skip-docs" }
    if ($Http)      { $setupArgs += "--http" }

    Invoke-Step "Running index setup and building MCP server" {
        if ($setupArgs.Count -gt 0) {
            & npm run setup -- @setupArgs
        } else {
            & npm run setup
        }
    }

    if (-not $Http) {
        $stdioEntry = (Join-Path $RepoRoot "dist\server-stdio.js") -replace "\\", "/"
        Write-Host ""
        Write-Host "====================================================" -ForegroundColor Green
        Write-Host "  Setup complete! Ready for on-demand STDIO MCP.    " -ForegroundColor Green
        Write-Host "====================================================" -ForegroundColor Green
        Write-Host ""
        Write-Host "Add this to your s&box project's MCP config (e.g. .opencode/config.json, .cursor/mcp.json, etc.):"
        Write-Host ""
        Write-Host "{"
        Write-Host '  "mcpServers": {'
        Write-Host '    "sbox-knowledge": {'
        Write-Host '      "command": "node",'
        Write-Host "      `"args`": [`"$stdioEntry`"]"
        Write-Host '    }'
        Write-Host '  }'
        Write-Host "}"
        Write-Host ""
    }
} finally {
    Pop-Location
}
