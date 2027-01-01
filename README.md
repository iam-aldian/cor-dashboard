# COR Monitoring Dashboard (lokal)

Buka `index.html` dengan double-click (Chrome / Edge). Tidak perlu internet dan tidak perlu server.

## Isi folder
- `index.html` halaman utama
- `css/style.css` tampilan (warna, tema terang/gelap, ukuran). Edit di sini untuk mengubah gaya.
- `js/app.js` logika halaman dan grafik
- `js/data.js` data dashboard (dibuat otomatis oleh `update_data.py`, jangan diedit manual)
- `images/logo.svg` logo. Ganti dengan logo Anda (nama file sama).
- `update_data.py` / `update_data.bat` memperbarui data
- `manual_status.csv` status manual: presentasi SKK Migas (`Sudah` / `Belum`) dan catatan per sumur
- `input/` tempat file sumber

## Cara memperbarui data
**Di laptop kantor (tanpa Python):** kirim ledger terbaru, KKE, ekspor SAP dan PDF ke Claude, lalu ganti `js/data.js` dengan hasilnya (atau pakai tombol "Ganti data" di dashboard). Dua cara di bawah ini untuk komputer yang punya Python.

1. Taruh file terbaru di folder `input`:
   - `input/ledger/`  ledger final, mis. `23-190-217-OO_TN-AA389.xlsx`
   - `input/kke/`     `KKE_sumur_TN-AA389.xlsx`
   - `input/sap/`     ekspor ledger SAP, mis. `TN-AA389.XLSX`
   - `input/dokumen/` PDF `Submit COR <AFE> <Sumur>.pdf` dan `BS-19 <AFE> <Sumur>.pdf`
2. Pasang sekali: `pip install openpyxl`
3. Jalankan `update_data.bat` (atau `python update_data.py`).
4. Buka / refresh `index.html`.

Folder sumber bisa di tempat lain: `python update_data.py --ledger D:\Ledger --kke D:\KKE --sap D:\SAP --docs D:\Output`

## Aturan hitung
- Budget = budget final (evaluasi SKK Migas) dari KKE. Actual = total ledger.
- General Cost = SP Line 45-52. WLI = SP Line 39-42 (+ Line 24 untuk sumur sidetrack).
- Posting finance dikenali dari Document Header Text SAP: "General Cost COR" dan "Recoding WLI Cost".
- Selisih ledger vs SAP = SP lain belum direquest + (GC request - posting) + (WLI request - posting) + sisa. Sisa harus 0.00.
- Baris SP lain yang nilainya sama dengan posting SAP non-SP (diposting sekitar/setelah tanggal request) dianggap sudah diposting dan tidak dihitung sebagai belum direquest.

## Keamanan data
`data.js` berisi angka internal PHM / SKK Migas. Jangan di-commit, jangan diunggah ke GitHub. Untuk data asli, buka `index.html` dari folder lokal. Versi GitHub Pages hanya untuk data contoh: tombol "Ganti data" menyimpan data di localStorage, yang berlaku untuk seluruh `iam-aldian.github.io` (situs lain di akun yang sama ikut bisa membacanya). Tombol "Hapus data" menghapus salinan itu.

## Catatan repo ini
Repo ini hanya berisi kode. Data asli (`js/data.js`, folder `input/`, `manual_status.csv`) sengaja tidak ikut di-commit (lihat `.gitignore`).
Tanpa `js/data.js`, dashboard menampilkan **data contoh** (angka karangan). Buat `data.js` asli di komputer yang punya Python (`update_data.py`), atau minta Claude membuatkannya.

Panduan lengkap memakai dari GitHub: lihat `PANDUAN_GIT.md`.


## Potential NCR

Setelah `update_data.py`, jalankan `python ncr.py` (sudah otomatis di `update_data.bat`). Skrip membaca ledger di `input\ledger`, menghitung Line yang over budget SKK, dan menambahkan tab **Potential NCR** lengkap dengan justifikasi. Over-run di bawah USD 1,000 dianggap minor dan tidak dihitung (ubah dengan `--min`).
