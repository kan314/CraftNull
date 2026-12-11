@echo off
rem Start the live CraftNull site in the background (Task Scheduler job "CraftNull Web")
schtasks /run /tn "CraftNull Web"
if errorlevel 1 (
  echo Background job not found. Running in this window instead. Closing this window stops the site.
  cd /d "%~dp0"
  node scripts\keep-web.mjs
)
timeout /t 5
