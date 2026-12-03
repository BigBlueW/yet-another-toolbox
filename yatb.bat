@echo off
cd /d "%~dp0"
python yatb.py %*
if errorlevel 1 pause
