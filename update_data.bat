@echo off
cd /d "%~dp0"
python update_data.py
python ncr.py
python cek_data.py
echo.
echo Selesai. Buka index.html di browser.
pause
