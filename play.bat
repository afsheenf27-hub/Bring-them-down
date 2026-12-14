@echo off
cd /d "%~dp0"
title Clear the Ward
where python >nul 2>&1
if errorlevel 1 (
  echo Install Python 3.12 or newer, then run this again.
  pause
  exit /b 1
)
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
if not exist model\tutor.onnx (
  echo Training the tutor. This runs once.
  .venv\Scripts\python.exe -m engine.tutor
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
.venv\Scripts\python.exe -u mind-maze\server.py
if errorlevel 1 pause
