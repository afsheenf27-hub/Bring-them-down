@echo off
cd /d "%~dp0"
title Bring Them Down
where python >nul 2>&1
if errorlevel 1 (
  echo Install Python 3.12 or newer, then run this again.
  pause
  exit /b 1
)
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
if not exist model\scanner.onnx (
  echo Training the clinic scanner. This runs once.
  .venv\Scripts\python.exe -m engine.model
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
.venv\Scripts\python.exe -u rescue\server.py
if errorlevel 1 pause
