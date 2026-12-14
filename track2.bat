@echo off
cd /d "%~dp0"
title Lantern Hall
where python >nul 2>&1
if errorlevel 1 (
  echo Install Python 3.12 or newer, then run this again.
  pause
  exit /b 1
)
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
if not exist model\warden.onnx (
  echo Training the warden. This runs once.
  .venv\Scripts\python.exe -m engine.warden
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
.venv\Scripts\python.exe -u track2\server.py
if errorlevel 1 pause
