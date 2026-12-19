@echo off
rem DMS Scan Agent installer — per-user, no admin needed.
rem Copies the agent to %LOCALAPPDATA%\DmsScanAgent and registers it to run at logon,
rem so scanning is always available without starting anything by hand.

setlocal enabledelayedexpansion
set "DIR=%LOCALAPPDATA%\DmsScanAgent"

rem Stop any running copy first: a running agent locks its own exe, which would make the
rem copy below (and the new instance taking over the single-instance lock) fail.
taskkill /F /IM DmsScanAgent.exe >nul 2>&1
rem Give Windows a moment to actually release the exe file lock after the kill.
timeout /t 2 /nobreak >nul

if not exist "%DIR%" mkdir "%DIR%"
copy /y "%~dp0DmsScanAgent.exe" "%DIR%\DmsScanAgent.exe" >nul
if errorlevel 1 (
    echo [ERROR] Could not copy DmsScanAgent.exe - the old agent is still running.
    echo Open Task Manager, end every DmsScanAgent.exe process, then run install.bat again.
    pause
    exit /b 1
)

rem The downloaded exe carries a "came from the internet" mark; left in place, Windows
rem SmartScreen/antivirus may silently refuse to start the background agent. Strip it.
powershell -NoProfile -Command "Unblock-File -LiteralPath \"$env:LOCALAPPDATA\DmsScanAgent\DmsScanAgent.exe\"" >nul 2>&1

reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v DmsScanAgent /t REG_SZ /d "\"%DIR%\DmsScanAgent.exe\"" /f >nul
if errorlevel 1 (
    echo [ERROR] Could not register the startup entry
    pause
    exit /b 1
)

rem Start it now (no restart needed).
start "" "%DIR%\DmsScanAgent.exe"

rem Verify the agent actually came up before declaring success (it can take a few
rem seconds on first launch while the single-file bundle unpacks itself).
set "OK="
for /l %%i in (1,1,15) do (
    if not defined OK (
        curl.exe -s -m 2 http://127.0.0.1:18773/ping 2>nul | findstr /c:"dms-scan-agent" >nul && set "OK=1"
    )
    if not defined OK timeout /t 1 /nobreak >nul
)

echo.
if defined OK (
    rem A ping alone is not enough: an OLD agent that survived the kill would also answer.
    rem Check the reported version so a stale agent can never pass as a successful install.
    set "VER=0"
    for /f %%v in ('powershell -NoProfile -Command "try { (Invoke-RestMethod -Uri http://127.0.0.1:18773/ping -TimeoutSec 3).version } catch { 0 }"') do set "VER=%%v"
    if "!VER!"=="5" (
        echo DMS Scan Agent v5 installed and running.
        echo It will start automatically with Windows from now on.
    ) else (
        echo [ERROR] An OLD agent version ^(v!VER!^) is still running on this PC.
        echo The new agent cannot take over while the old one lives.
        echo 1. Open Task Manager and end every DmsScanAgent.exe process.
        echo 2. Run install.bat again.
        echo If it keeps coming back, restart Windows, then run install.bat BEFORE scanning.
    )
) else (
    echo [WARNING] Installed, but the agent did not start.
    echo This is usually antivirus/SmartScreen blocking it.
    echo Check the antivirus quarantine, then run install.bat again.
    echo Details are written to %DIR%\agent.log
)
echo To remove it later, run uninstall.bat
echo.
timeout /t 5 >nul
