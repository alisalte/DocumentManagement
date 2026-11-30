@echo off
rem DMS Scan Agent installer — per-user, no admin needed.
rem Copies the agent to %LOCALAPPDATA%\DmsScanAgent and registers it to run at logon,
rem so scanning is always available without starting anything by hand.

setlocal
set "DIR=%LOCALAPPDATA%\DmsScanAgent"

if not exist "%DIR%" mkdir "%DIR%"
copy /y "%~dp0DmsScanAgent.exe" "%DIR%\DmsScanAgent.exe" >nul
if errorlevel 1 (
    echo [ERROR] Could not copy DmsScanAgent.exe
    pause
    exit /b 1
)

reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v DmsScanAgent /t REG_SZ /d "\"%DIR%\DmsScanAgent.exe\"" /f >nul
if errorlevel 1 (
    echo [ERROR] Could not register the startup entry
    pause
    exit /b 1
)

rem Start it now (no restart needed). Already running? The second instance exits by itself.
start "" "%DIR%\DmsScanAgent.exe"

echo.
echo DMS Scan Agent installed successfully.
echo It will start automatically with Windows from now on.
echo To remove it later, run uninstall.bat
echo.
timeout /t 5 >nul
