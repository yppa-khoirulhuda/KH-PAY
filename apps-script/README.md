# KH PAY – Google Apps Script source

Folder ini menyimpan sumber tampilan untuk project Google Apps Script KH PAY.

## File
- `Index.html`: halaman HTMLService utama. File ini menggunakan `google.script.run` untuk memanggil fungsi backend Apps Script.
- `logo-khoirulhuda.png`: logo yayasan yang digunakan oleh halaman login dan header.

## Penting
`Index.html` tidak dapat dijalankan langsung sebagai halaman statis GitHub Pages karena bergantung pada runtime `google.script.run`. GitHub menyimpan dan mengelola versi sumber; Google Apps Script tetap menjalankan backend serta merender halaman.

## Fitur beberapa jenis pembayaran lainnya
- Saat memilih jenis `Lainnya`, petugas dapat menambah beberapa baris biaya dalam satu formulir (misalnya uang ujian, seragam, kitab, atau kegiatan).
- Setiap baris memiliki nama jenis biaya dan nominal sendiri; total nominal dihitung otomatis.
- Semua item disimpan sebagai baris terpisah di `Riwayat Pembayaran` dan `Rekap Pembayaran Lainnya`, tetapi menggunakan satu nomor kwitansi.
- Rekap Pembayaran Lainnya menambahkan kolom J untuk Nomor Kwitansi. Header lama di kolom J disiapkan otomatis saat fungsi rekap digunakan.
- Kwitansi menampilkan daftar item dan nominal masing-masing.
- Formulir dan backend masih menerima format lama satu keterangan/satu nominal untuk kompatibilitas.

## Fitur input pembayaran beberapa bulan
- Pada jenis pembayaran Syahriyyah, petugas dapat memilih lebih dari satu bulan.
- Setiap bulan menampilkan status, jumlah yang sudah dibayar, dan sisa tagihan.
- Bulan yang sudah lunas atau berstatus GRATIS otomatis dinonaktifkan.
- Nominal tiap bulan dapat disesuaikan untuk melanjutkan cicilan; total kwitansi dihitung otomatis.
- Satu kali pembayaran beberapa bulan menggunakan satu nomor kwitansi dan disimpan sebagai rincian bulanan terpisah.
- Nama penerima otomatis mengikuti nama akun yang login. Backend mengambil nama dari sesi login, bukan mempercayai isian browser.
- Backend memeriksa ulang sisa tagihan di dalam Script Lock sebelum menyimpan, termasuk menolak pembayaran ganda dan nominal yang melebihi sisa tagihan.

## Menerapkan pembaruan tampilan
1. Salin seluruh isi `Code.gs` dari root repository ke file script `Code.gs` pada project Google Apps Script. File ini mencakup autentikasi, hak akses, penyimpanan transaksi, dan validasi pembayaran beberapa bulan.
2. Salin seluruh isi `apps-script/Index.html` dari folder ini ke file HTML bernama `Index` pada project Google Apps Script.
3. Pastikan kedua file berasal dari branch dan commit yang sama agar frontend dan backend cocok.
4. Simpan semua perubahan.
5. Buka **Deploy → Manage deployments → Edit** pada deployment web app yang sedang digunakan.
6. Pilih **New version**, lalu **Deploy**.
7. Pastikan URL deployment tetap sama agar pembungkus PWA di GitHub Pages tetap mengarah ke aplikasi yang benar.

## Batas perubahan
Pembaruan pada folder ini hanya menyentuh tampilan HTML/CSS dan aset logo. Jangan mengganti `Code.gs` atau mengubah database untuk menerapkan pembaruan visual ini. Uji login, pemuatan data, input pembayaran, QR scanner, dan cetak laporan setelah deployment.- Pada jenis pembayaran Syahriyyah, petugas dapat memilih lebih dari satu bulan.
- Setiap bulan menampilkan status, jumlah yang sudah dibayar, dan sisa tagihan.
- Bulan yang sudah lunas atau berstatus GRATIS otomatis dinonaktifkan.
- Nominal tiap bulan dapat disesuaikan untuk melanjutkan cicilan; total kwitansi dihitung otomatis.
- Satu kali pembayaran beberapa bulan menggunakan satu nomor kwitansi dan disimpan sebagai rincian bulanan terpisah.
- Nama penerima otomatis mengikuti nama akun yang login. Backend mengambil nama dari sesi login, bukan mempercayai isian browser.
- Backend memeriksa ulang sisa tagihan di dalam Script Lock sebelum menyimpan, termasuk menolak pembayaran ganda dan nominal yang melebihi sisa tagihan.

## Menerapkan pembaruan tampilan
1. Salin seluruh isi `Code.gs` dari root repository ke file script `Code.gs` pada project Google Apps Script. File ini mencakup autentikasi, hak akses, penyimpanan transaksi, dan validasi pembayaran beberapa bulan.
2. Salin seluruh isi `apps-script/Index.html` dari folder ini ke file HTML bernama `Index` pada project Google Apps Script.
3. Pastikan kedua file berasal dari branch dan commit yang sama agar frontend dan backend cocok.
4. Simpan semua perubahan.
5. Buka **Deploy → Manage deployments → Edit** pada deployment web app yang sedang digunakan.
6. Pilih **New version**, lalu **Deploy**.
7. Pastikan URL deployment tetap sama agar pembungkus PWA di GitHub Pages tetap mengarah ke aplikasi yang benar.

## Batas perubahan
Pembaruan pada folder ini hanya menyentuh tampilan HTML/CSS dan aset logo. Jangan mengganti `Code.gs` atau mengubah database untuk menerapkan pembaruan visual ini. Uji login, pemuatan data, input pembayaran, QR scanner, dan cetak laporan setelah deployment.