@echo off
rem Removes DMS Scan Agent: stops it, deletes the startup entry and the installed files.

taskkill /IM DmsScanAgent.exe /F >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v DmsScanAgent /f >nul 2>&1
rmdir /s /q "%LOCALAPPDATA%\DmsScanAgent" >nul 2>&1

echo.
echo DMS Scan Agent was removed.
echo.
timeout /t 5 >nul
