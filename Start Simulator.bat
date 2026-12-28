@echo off
rem Double-click this file to start the IT Support Simulator.
cd /d "%~dp0"
if not exist node_modules\electron (
  echo First run: installing the app's one dependency ^(Electron^). This needs internet and takes a minute...
  call npm install --no-fund --no-audit
)
start "" /b cmd /c "npm start"
