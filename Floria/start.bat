@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE=node"
where node >nul 2>nul && goto run
set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE%" goto run
echo Node.js табылмады. Оны https://nodejs.org сайтынан орнатып (LTS), осы файлды қайта ашыңыз.
pause
exit /b 1
:run
"%NODE%" server.js --open
if errorlevel 1 pause
