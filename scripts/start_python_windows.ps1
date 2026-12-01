# OMNIRADAR Python FastAPI + Worker Startup Script (Windows PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "Setting up OMNIRADAR Python FastAPI Backend..." -ForegroundColor Cyan

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example" -ForegroundColor Green
}

if (-not (Test-Path ".venv")) {
    python -m venv .venv
}

.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

Write-Host "Running Alembic database migrations..." -ForegroundColor Yellow
Push-Location backend
alembic upgrade head
Pop-Location

Write-Host "Starting Python FastAPI API (port 8000) and Background Worker..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD\backend'; ..\.venv\Scripts\Activate.ps1; python -m app.worker"
Push-Location backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
Pop-Location
