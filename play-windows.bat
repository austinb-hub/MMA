@echo off
rem Double-click this to play HEADKICKED with a friend from this computer.
setlocal
title HEADKICKED
cd /d "%~dp0"
if not exist "tools\host.mjs" goto zipped
where node >nul 2>nul
if errorlevel 1 goto nonode
node tools\host.mjs %*
echo.
pause
exit /b

:zipped
echo.
echo   The game is still inside its ZIP file.
echo   Right-click the ZIP, choose "Extract All", open the new folder and double-click play-windows.bat there.
echo.
pause
exit /b 1

:nonode
echo.
echo   This needs Node.js, a free program that runs the game. It is not on this computer yet.
echo.
echo     1. The download page opens now. Get the version marked LTS and install it (Next, Next, Finish).
echo     2. Close this window and double-click play-windows.bat again.
echo.
echo   Page: https://nodejs.org/en/download
echo.
pause
start "" "https://nodejs.org/en/download"
exit /b 1
