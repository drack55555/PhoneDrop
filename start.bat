@echo off
title PhoneDrop Server
cd /d "%~dp0"

echo Starting PhoneDrop...
start "" /b cmd /c "timeout /t 1 /nobreak >nul && start "" http://localhost:3000"
node server.js
echo.
pause
