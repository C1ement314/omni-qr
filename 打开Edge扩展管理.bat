@echo off
setlocal
set "EXT_DIR=%~dp0"
if "%EXT_DIR:~-1%"=="\" set "EXT_DIR=%EXT_DIR:~0,-1%"
powershell -NoProfile -Command "Set-Clipboard -Value $env:EXT_DIR"
start "" msedge "edge://extensions"
endlocal
