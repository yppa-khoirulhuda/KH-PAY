# KH PAY – Google Apps Script source

Folder ini menyimpan sumber tampilan untuk project Google Apps Script KH PAY.

## File
- `Index.html`: halaman HTMLService utama. File ini menggunakan `google.script.run` untuk memanggil fungsi backend Apps Script.
- `logo-khoirulhuda.png`: logo yayasan yang digunakan oleh halaman login dan header.

## Penting
`Index.html` tidak dapat dijalankan langsung sebagai halaman statis GitHub Pages karena bergantung pada runtime `google.script.run`. GitHub menyimpan dan mengelola versi sumber; Google Apps Script tetap menjalankan backend serta merender halaman.

## Menerapkan pembaruan tampilan
1. Buka `Index.html` dari folder ini dan salin seluruh isinya.
2. Buka project KH PAY di Google Apps Script.
3. Buka file HTML bernama `Index` (atau `Index.html` di editor).
4. Ganti isi file dengan sumber dari repository, lalu simpan.
5. Buka **Deploy → Manage deployments → Edit** pada deployment web app yang sedang digunakan.
6. Pilih **New version**, lalu **Deploy**.
7. Pastikan URL deployment tetap sama agar pembungkus PWA di GitHub Pages tetap mengarah ke aplikasi yang benar.

## Batas perubahan
Pembaruan pada folder ini hanya menyentuh tampilan HTML/CSS dan aset logo. Jangan mengganti `Code.gs` atau mengubah database untuk menerapkan pembaruan visual ini. Uji login, pemuatan data, input pembayaran, QR scanner, dan cetak laporan setelah deployment.