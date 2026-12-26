@echo off
setlocal EnableDelayedExpansion
title Install Server Console
cd /d "%~dp0"
echo.
echo  ==========================================================
echo    Server Console - installer
echo  ==========================================================
echo.
echo  This copies the Server Console to a permanent folder, keeps your
echo  settings if it's already installed, and makes shortcuts.
echo  You can run it again later to update to a newer version.
echo.

rem ---------- 1. Node.js 22 or newer ----------
set "NODEMAJOR="
for /f "tokens=1 delims=." %%v in ('node -v 2^>nul') do set "NODEMAJOR=%%v"
if not defined NODEMAJOR goto NONODE
set "NODEMAJOR=!NODEMAJOR:v=!"
if !NODEMAJOR! LSS 22 goto OLDNODE
echo  [OK] Node.js !NODEMAJOR! is installed.
echo.

rem ---------- 2. Where to install ----------
set "TARGET=C:\Server Console"
if exist "%~dp0data\config.json" set "TARGET=%~dp0"
if "!TARGET:~-1!"=="\" set "TARGET=!TARGET:~0,-1!"
echo  Where should the Server Console live?
echo  Press Enter to use:  !TARGET!
set "ANSWER="
set /p "ANSWER=  Or type another folder: "
if defined ANSWER set "TARGET=!ANSWER:"=!"
if "!TARGET:~-1!"=="\" set "TARGET=!TARGET:~0,-1!"
set "HERE=%~dp0"
set "HERE=!HERE:~0,-1!"
echo.

if /i "!TARGET!"=="!HERE!" (
  echo  [OK] Installing in this folder.
  goto DATA
)
if exist "!TARGET!\data\config.json" (
  echo  Found an existing Server Console. Updating it. Your settings, password and backups are kept.
  echo  If it's running, close its window first: click Stop in the console, then press Ctrl+C.
  pause
)
robocopy "!HERE!" "!TARGET!" /E /XD data .git servers node_modules /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto COPYFAIL
echo  [OK] Files copied to !TARGET!

:DATA
rem ---------- 3. Bring over the old dashboard's settings ----------
if exist "!TARGET!\data\config.json" goto SHORTCUTS
echo.
echo  Did you use the older Minecraft dashboard before?
echo  Type its folder to bring over your password, servers and backups,
set "OLD="
set /p "OLD=  or press Enter to skip: "
if not defined OLD goto SHORTCUTS
set "OLD=!OLD:"=!"
if not exist "!OLD!\data\config.json" (
  echo  No data\config.json in that folder, so nothing was copied. You can set things up in the browser.
  goto SHORTCUTS
)
robocopy "!OLD!\data" "!TARGET!\data" /E /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (echo  Could not copy the old settings. You can set things up in the browser.) else (echo  [OK] Old settings, servers and backups copied.)

:SHORTCUTS
rem ---------- 4. Shortcuts ----------
echo.
set "PS=powershell -NoProfile -ExecutionPolicy Bypass -Command"
set "MK=$w=New-Object -ComObject WScript.Shell; function mk($dir){ $l=$w.CreateShortcut((Join-Path $dir 'Server Console.lnk')); $l.TargetPath='!TARGET!\Start Server Console.bat'; $l.WorkingDirectory='!TARGET!'; $l.IconLocation=$env:SystemRoot+'\System32\shell32.dll,15'; $l.Description='Run and watch your Minecraft servers'; $l.Save() }"
%PS% "!MK!; mk ([Environment]::GetFolderPath('Desktop')); mk ([Environment]::GetFolderPath('Programs'))" >nul 2>&1
if errorlevel 1 (echo  Could not make the Desktop shortcut. Start it with "Start Server Console.bat" in !TARGET!.) else (echo  [OK] Shortcuts added to the Desktop and the Start menu.)

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
echo.
choice /c YN /m "  Start the Server Console automatically when you sign in to Windows"
if errorlevel 2 goto OLDSTARTUP
%PS% "!MK!; mk ([Environment]::GetFolderPath('Startup'))" >nul 2>&1
echo  [OK] It will start when you sign in.

:OLDSTARTUP
rem ---------- 5. Old startup shortcuts from the earlier tools ----------
set "FOUND="
for %%f in ("!STARTUP!\*ATM10*" "!STARTUP!\*Dashboard*" "!STARTUP!\*ServerCheck*" "!STARTUP!\*Server Watch*") do (
  if not defined FOUND (echo. & echo  These old startup shortcuts would start the servers a second time:)
  set "FOUND=1"
  echo     %%~nxf
)
if not defined FOUND goto DONE
choice /c YN /m "  Remove them (recommended)"
if errorlevel 2 goto DONE
for %%f in ("!STARTUP!\*ATM10*" "!STARTUP!\*Dashboard*" "!STARTUP!\*ServerCheck*" "!STARTUP!\*Server Watch*") do del "%%~f" >nul 2>&1
echo  [OK] Removed.

:DONE
echo.
echo  ==========================================================
echo    Installed in: !TARGET!
echo    Next: open it, choose a password and add your server.
echo    The setup guide is SETUP.md in that folder.
echo  ==========================================================
echo.
choice /c YN /m "  Start the Server Console now"
if errorlevel 2 goto END
start "" "!TARGET!\Start Server Console.bat"
goto END

:NONODE
echo  Node.js is not installed. It's free and the Server Console needs it.
echo  The download page opens now: install the LTS version, then run this installer again.
start https://nodejs.org/en/download
goto END

:OLDNODE
echo  Your Node.js is version !NODEMAJOR!, but the Server Console needs version 22 or newer.
echo  The download page opens now: install the LTS version, then run this installer again.
start https://nodejs.org/en/download
goto END

:COPYFAIL
echo  Could not copy the files to !TARGET!. Pick a folder you can write to, for example
echo  a folder in your user folder, or right-click this file and choose Run as administrator.

:END
echo.
pause
