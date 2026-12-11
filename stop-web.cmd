@echo off
rem Stop the live CraftNull site until start-web.cmd or the next sign-in
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo stop> "%~dp0logs\web.stop"
echo Stopping CraftNull...
timeout /t 5
