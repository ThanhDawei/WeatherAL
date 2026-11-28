# ==============================================================================
# WeatherAL - Persistent Background Stack Runner (stays alive as daemon)
# Launches all 4 services and keeps them running until terminated:
#   1. FastAPI ML & CV Service        -> http://127.0.0.1:8000
#   2. ASP.NET Core 8 Web API         -> http://127.0.0.1:5000
#   3. .NET 8 IoT Sensor Worker       -> Background simulator
#   4. React + Vite Frontend SPA      -> http://localhost:5173
# ==============================================================================

$ErrorActionPreference = "Continue"
$Root = $PSScriptRoot
$LogDir = Join-Path $Root "logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$PyExe = Join-Path $Root "ml-service\.venv\Scripts\python.exe"
if (-not (Test-Path $PyExe)) { $PyExe = "python" }

$procs = @()

try {
    Write-Host "[WeatherAL] Launching ML/CV FastAPI (:8000)..."
    $procs += Start-Process -FilePath $PyExe `
        -ArgumentList "-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", "8000" `
        -WorkingDirectory (Join-Path $Root "ml-service") `
        -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $LogDir "ml-service.log") `
        -RedirectStandardError (Join-Path $LogDir "ml-service.err.log")

    Write-Host "[WeatherAL] Launching ASP.NET Core 8 API (:5000)..."
    $procs += Start-Process -FilePath "dotnet" `
        -ArgumentList "run", "--project", "backend/src/WeatherAL.API" `
        -WorkingDirectory $Root `
        -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $LogDir "api.log") `
        -RedirectStandardError (Join-Path $LogDir "api.err.log")

    Write-Host "[WeatherAL] Launching .NET 8 IoT Worker Simulator..."
    $procs += Start-Process -FilePath "dotnet" `
        -ArgumentList "run", "--project", "backend/src/WeatherAL.Worker" `
        -WorkingDirectory $Root `
        -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $LogDir "worker.log") `
        -RedirectStandardError (Join-Path $LogDir "worker.err.log")

    Write-Host "[WeatherAL] Launching React + Vite Frontend (:5173)..."
    $procs += Start-Process -FilePath "cmd.exe" `
        -ArgumentList "/c", "npm.cmd run dev -- --host 127.0.0.1 --port 5173" `
        -WorkingDirectory (Join-Path $Root "frontend") `
        -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $LogDir "frontend.log") `
        -RedirectStandardError (Join-Path $LogDir "frontend.err.log")

    # Wait and report readiness for all 3 HTTP endpoints
    $checks = @(
        @{ Name = "ML/CV FastAPI"; Url = "http://127.0.0.1:8000/health"; Ready = $false },
        @{ Name = "ASP.NET Core API"; Url = "http://127.0.0.1:5000/api/stations"; Ready = $false },
        @{ Name = "React Frontend"; Url = "http://127.0.0.1:5173/"; Ready = $false }
    )

    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        $allReady = $true
        foreach ($c in $checks) {
            if (-not $c.Ready) {
                try {
                    $resp = Invoke-WebRequest -Uri $c.Url -UseBasicParsing -TimeoutSec 2
                    if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                        $c.Ready = $true
                        Write-Host "[READY] $($c.Name) -> $($c.Url) (HTTP $($resp.StatusCode))"
                    } else {
                        $allReady = $false
                    }
                } catch {
                    $allReady = $false
                }
            }
        }
        if ($allReady) {
            Write-Host "[WeatherAL] ALL SERVICES UP AND RUNNING!"
            break
        }
    }

    foreach ($c in $checks) {
        if (-not $c.Ready) {
            Write-Host "[PENDING] $($c.Name) did not respond yet at $($c.Url) - check logs/"
        }
    }

    # Keep parent daemon alive so child services remain running
    while ($true) {
        Start-Sleep -Seconds 30
    }
}
finally {
    foreach ($p in $procs) {
        if ($p -and -not $p.HasExited) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
}
