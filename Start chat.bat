@echo off
title SovaVis projects
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed. Install the LTS version from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\@anthropic-ai\sdk" (
  echo Setting up for the first time. This takes about a minute.
  call npm install --omit=dev --no-fund --no-audit
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4300/"
node --disable-warning=ExperimentalWarning server.js
echo.
echo The chat has stopped.
pause
