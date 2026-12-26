@echo off
setlocal
cd /d "%~dp0"
set "COMANDO=%~1"
if "%COMANDO%"=="" set "COMANDO=start"
npm run %COMANDO%
