@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python app.py
) else (
  py -3 app.py
)
if errorlevel 1 echo If Flask is missing, install it with: python -m pip install -r requirements.txt
pause
