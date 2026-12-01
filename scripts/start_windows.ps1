# OMNIRADAR Windows Local Startup Script (PowerShell)
# Usage: Right-click -> Run with PowerShell, or run: .\scripts\start_windows.ps1

$ErrorActionPreference = "Stop"
Write-Host "Starting OMNIRADAR (Local-First Web Intelligence Platform)..." -ForegroundColor Cyan

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example" -ForegroundColor Green
}

if (-not (Test-Path "node_modules")) {
    Write-Host "Installing Node.js dependencies..." -ForegroundColor Yellow
    npm install
}

Write-Host "Launching OMNIRADAR full-stack server on http://localhost:3000 ..." -ForegroundColor Green
npm run dev
