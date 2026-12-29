@echo off
cd /d "%~dp0"
python --version >nul 2>&1
if errorlevel 1 (
  echo.
  echo GAGAL: Python tidak ditemukan di komputer ini, jadi data.js TIDAK diperbarui.
  echo Kirim file ledger, KKE dan SAP terbaru ke Claude untuk dibuatkan data.js,
  echo atau jalankan skrip ini di komputer yang punya Python.
  echo.
  pause
  exit /b 1
)
python update_data.py && python ncr.py && python cek_data.py
echo.
echo Selesai. Buka index.html di browser atau muat js\data.js lewat tombol Ganti data.
pause
