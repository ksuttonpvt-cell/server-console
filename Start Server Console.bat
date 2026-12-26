@echo off
title Server Console
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed. Opening the download page...
  echo  Install the LTS version, then double-click this file again.
  start https://nodejs.org/en/download
  pause
  exit /b
)
start "" http://localhost:8765
set "RESTARTED="

:RUN
node server.js %RESTARTED%
set CODE=%errorlevel%
rem 0 = closed on purpose (Ctrl+C), 3 = crashed too often and gave up, 4 = restart after an update
if "%CODE%"=="0" goto END
if "%CODE%"=="3" goto GAVEUP
if "%CODE%"=="4" (
  echo.
  echo  Restarting the Server Console after an update...
  set "RESTARTED="
  goto RUN
)
echo.
echo  The Server Console stopped unexpectedly - code %CODE%.
echo  Starting it again in 10 seconds. Close this window to cancel.
timeout /t 10 /nobreak >nul
set "RESTARTED=--restarted"
goto RUN

:GAVEUP
echo.
echo  The Server Console crashed 4 times in 10 minutes, so it stopped restarting itself.
echo  The error is in data\console-crash.log. Double-click this file to start it again.

:END
pause
