@echo off
rem Starts TELO Harness in this window. Close the window to stop it.
cd /d "%~dp0\..\.."
node server\server.js
if errorlevel 1 pause
