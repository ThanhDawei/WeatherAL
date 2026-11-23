# ==============================================================================
# WeatherAL - Run Full Stack Locally Without Docker (Windows PowerShell)
# Launches:
#   1. Python ML & CV FastAPI Service  -> http://localhost:8000
#   2. ASP.NET Core 8 Web API (SQLite) -> http://localhost:5000
#   3. .NET 8 IoT Sensor Worker        -> Background simulator
#   4. React + Vite Frontend SPA       -> http://localhost:5173
# ==============================================================================

$Root = $PSScriptRoot
$PyExe = Join-Path $Root "ml-service\.venv\Scripts\python.exe"
if (-not (Test-Path $PyExe)) {
    $PyExe = "python"
}

Write-Host "Starting WeatherAL local stack (no Docker)..." -ForegroundColor Cyan

# 1. ML & CV Service
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root\ml-service'; `$Host.UI.RawUI.WindowTitle='WeatherAL - ML/CV (:8000)'; & '$PyExe' -m uvicorn api.main:app --host 127.0.0.1 --port 8000"
)

# 2. ASP.NET Core 8 Web API (Development profile -> SQLite local file)
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='WeatherAL - API (:5000)'; dotnet run --project backend/src/WeatherAL.API"
)

Start-Sleep -Seconds 3

# 3. .NET 8 Worker Service (IoT Sensor Simulator)
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='WeatherAL - Worker Simulator'; dotnet run --project backend/src/WeatherAL.Worker"
)

# 4. React + TypeScript Frontend
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root\frontend'; `$Host.UI.RawUI.WindowTitle='WeatherAL - Frontend (:5173)'; npm.cmd run dev"
)

Write-Host "All 4 services launched in separate terminals!" -ForegroundColor Green
Write-Host "  - Frontend UI : http://localhost:5173"
Write-Host "  - Swagger API : http://localhost:5000/swagger"
Write-Host "  - ML/CV Docs  : http://localhost:8000/docs"
