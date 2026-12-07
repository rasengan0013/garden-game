@echo off
rem Start the local Flask server.
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python app.py
) else (
  py -3 app.py
)
if errorlevel 1 echo Install Python 3 and Flask, then run: py -3 -m pip install -r requirements.txt
pause
