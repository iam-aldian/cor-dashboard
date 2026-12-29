# Panduan memakai dashboard dari GitHub (Windows)

Repo: https://github.com/iam-aldian/cor-dashboard  (private)

## A. Setup sekali saja
1. Pasang **Git for Windows**: https://git-scm.com/download/win (klik Next terus sampai selesai).
2. Pasang **Python 3** (python.org), centang "Add Python to PATH". Lalu buka Command Prompt dan jalankan:
   `pip install openpyxl`
3. Pilih folder tempat dashboard, misalnya `D:\COR`. Buka Command Prompt di folder itu (ketik `cmd` di address bar File Explorer lalu Enter), jalankan:
   `git clone https://github.com/iam-aldian/cor-dashboard`
   Saat pertama kali, akan muncul jendela login GitHub di browser. Login dengan akun `iam-aldian`.
4. Masuk ke folder `cor-dashboard`. File data tidak ikut GitHub, jadi buat sendiri:
   - Taruh file sumber di folder `input` (lihat README.md: `input\ledger`, `input\kke`, `input\sap`, `input\dokumen`).
   - Double-click `update_data.bat`. Ini membuat `js\data.js` dan `manual_status.csv`.
   - Atau, kalau sudah punya `data.js` dan `manual_status.csv` dari zip sebelumnya, salin keduanya ke folder `js` dan folder utama.
5. Double-click `index.html`.

## B. Setiap kali ada perubahan dari Claude
1. Double-click `ambil_update.bat` (menjalankan `git pull`).
2. Refresh `index.html` di browser (Ctrl+F5).
Data Anda (`js\data.js`, `input\`, `manual_status.csv`) tidak ikut tertimpa karena tidak dilacak Git.

## C. Setiap kali data berubah (ledger, KKE, SAP baru)
1. Timpa file lama di folder `input` dengan yang baru.
2. Double-click `update_data.bat`.
3. Refresh `index.html`.

## D. Masalah umum
- **"Your local changes would be overwritten"** saat `git pull`: berarti ada file kode yang Anda ubah sendiri. Jalankan `git checkout -- .` untuk mengembalikan file kode ke versi GitHub (file data aman), lalu `git pull` lagi. Kalau perubahan Anda perlu dipertahankan, minta saya yang mengeditnya.
- **Halaman menampilkan "DATA CONTOH":** `js\data.js` belum ada. Jalankan `update_data.bat`.
- **`python` tidak dikenali:** pasang ulang Python dan centang "Add Python to PATH".
- **Minta login terus:** pasang Git for Windows versi terbaru (sudah termasuk Git Credential Manager).
