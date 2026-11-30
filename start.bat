@echo off
rem Double-click to start Sales Helper. It sets up everything it needs by itself.
rem The first run needs internet (about 150 MB). After that it works offline.
setlocal
cd /d "%~dp0"
title Sales Helper

set "NODE_VER=v22.21.1"
set "NODE_DIR=%~dp0.runtime\node-%NODE_VER%-win-x64"

rem --- Node.js: use the one on this PC if it is new enough, otherwise a private copy in .runtime
if exist "%NODE_DIR%\node.exe" goto use_private
where node >nul 2>nul
if errorlevel 1 goto get_node
node -e "process.exit(Number(process.versions.node.split('.')[0])>=18?0:1)" >nul 2>nul
if errorlevel 1 goto get_node
goto have_node

:get_node
echo.
echo [1/3] Downloading Node.js (one time, about 35 MB)...
if not exist ".runtime" mkdir ".runtime"
curl.exe -L --fail -o ".runtime\node.zip" "https://nodejs.org/dist/%NODE_VER%/node-%NODE_VER%-win-x64.zip"
if errorlevel 1 powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -Uri 'https://nodejs.org/dist/%NODE_VER%/node-%NODE_VER%-win-x64.zip' -OutFile '.runtime\node.zip'"
if not exist ".runtime\node.zip" goto fail_download
tar.exe -xf ".runtime\node.zip" -C ".runtime"
if errorlevel 1 powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Force -Path '.runtime\node.zip' -DestinationPath '.runtime'"
del ".runtime\node.zip" >nul 2>nul
if not exist "%NODE_DIR%\node.exe" goto fail_download

:use_private
set "PATH=%NODE_DIR%;%PATH%"

:have_node
if exist "node_modules\vosk-browser\dist\vosk.js" goto have_packages
echo.
echo [2/3] Installing the app's packages (one time)...
call npm install --no-audit --no-fund
if errorlevel 1 goto fail_download

:have_packages
if exist "models\*.tar.gz" goto run
echo.
echo [3/3] Downloading the offline speech models (one time, about 80 MB)...
call npm run setup
if errorlevel 1 goto fail_download

:run
node server\server.js
goto end

:fail_download
echo.
echo Setup could not finish. Check that the internet is connected, then double-click start.bat again.

:end
echo.
pause
