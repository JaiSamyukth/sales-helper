@echo off
rem Starts Sales Helper. The first run needs internet (packages + speech models); after that it works offline.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install it from https://nodejs.org ^(version 18 or newer^), then double-click this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
if not exist models\*.tar.gz (
  call npm run setup
  if errorlevel 1 ( pause & exit /b 1 )
)
call npm start
pause
