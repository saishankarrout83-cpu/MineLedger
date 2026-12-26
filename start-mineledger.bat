@echo off
title MineLedger Launcher
echo ===================================================
echo   Starting MineLedger (Backend + React Frontend)
echo ===================================================
echo.

REM Ensure .env exists
if not exist "%~dp0backend\.env" (
  copy "%~dp0backend\.env.example" "%~dp0backend\.env" >nul
)

REM Start FastAPI backend in its own window
start "MineLedger Backend (FastAPI :8000)" cmd /k "cd /d %~dp0backend && uvicorn main:app --reload --port 8000"

REM Start React frontend in its own window
start "MineLedger Frontend (React :5173)" cmd /k "cd /d %~dp0frontend && npm run dev"

REM Wait briefly for dev servers to boot, then open the browser
timeout /t 4 /nobreak >nul
start "" "http://localhost:5173"

echo MineLedger is starting! Check the two opened windows.
echo Close those windows whenever you want to stop the servers.
timeout /t 5 >nul
