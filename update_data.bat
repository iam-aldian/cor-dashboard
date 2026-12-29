@echo off
cd /d "%~dp0"
python update_data.py
python ncr.py
echo.
echo Selesai. Buka index.html di browser.
pause
