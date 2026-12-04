# KH PAY – sumber Google Apps Script

Branch `payment-ui-refresh` berisi versi dasar stabil KH PAY dengan penyegaran tampilan formulir pembayaran, format nominal Indonesia, dan pemisahan fungsi laporan transaksi serta monitoring tagihan.

## File utama
- `Code.gs` di root repository: backend, autentikasi, hak akses, database, transaksi, laporan, dan perhitungan monitoring tagihan.
- `apps-script/Index.html`: antarmuka HTMLService, formulir pembayaran, laporan transaksi, monitoring tagihan, dan halaman lainnya.
- `apps-script/logo-khoirulhuda.png`: logo yayasan.

KH PAY berjalan melalui Google Apps Script karena antarmuka menggunakan `google.script.run`. GitHub menyimpan kode sumber; Google Apps Script menjalankan backend dan merender halaman.

## Laporan Transaksi
Menu ini merupakan catatan penerimaan yang benar-benar sudah masuk:
- Tanggal dan nomor kwitansi.
- Santri, unit, kelas, dan tahun pelajaran.
- Jenis pembayaran, detail bulan/keterangan, nominal.
- Metode pembayaran dan penerima.
- Filter periode tanggal, tahun pelajaran, unit, kelas, bulan, dan jenis pembayaran.
- Pencarian nama/ID, cetak, dan unduh PDF.

Jumlah kwitansi dihitung berdasarkan nomor kwitansi unik. Jika satu kwitansi berisi beberapa bulan atau beberapa rincian, kwitansi dihitung satu kali sementara seluruh baris detail dan nominal tetap ditampilkan.

## Monitoring Tagihan Santri
Menu ini berbeda dari Laporan Transaksi. Fungsinya memantau kewajiban Syahriyyah per santri:
- Status, tagihan, pembayaran, dan sisa untuk satu bulan penilaian.
- Jika filter bulan dibiarkan otomatis, bulan penilaian mengikuti bulan kalender saat ini. Jika filter bulan dipilih, sistem menilai bulan pilihan tersebut.
- Rincian status untuk bulan Juli sampai Juni tetap ditampilkan terpisah.

Aturan perhitungan:
- Status Lunas berarti tarif untuk satu bulan penilaian telah dibayar penuh; tidak perlu melunasi seluruh bulan sampai Juni.
- Untuk tahun pelajaran lampau, bulan penilaian tetap dihitung sebagai bulan jatuh tempo.
- Untuk tahun pelajaran yang sedang berjalan, bulan sebelum bulan berjalan dianggap sudah jatuh tempo pada rincian per bulan; bulan setelahnya belum jatuh tempo.
- Pembayaran bulan mendatang yang dipilih secara eksplisit ditampilkan sebagai Dibayar di Muka dan tidak dicampur dengan tagihan bulan penilaian.
- Untuk jenis Lainnya atau Semua Jenis, status dan penerimaan mengikuti bulan penilaian, tetapi total tagihan dan sisa tidak ditampilkan karena kategori biaya bebas belum memiliki tarif baku per santri.

## Pembayaran
- Syahriyyah mendukung pembayaran beberapa bulan dalam satu kwitansi.
- Setiap bulan menampilkan status, nominal yang telah dibayar, dan sisa per bulan.
- Bulan yang sudah lunas atau GRATIS tidak dapat dipilih kembali.
- Nominal per bulan dapat disesuaikan untuk pembayaran parsial; total kwitansi dihitung otomatis.
- Pembayaran beberapa bulan menggunakan satu nomor kwitansi dengan baris rincian terpisah.
- Pembayaran Lainnya mendukung beberapa item biaya dalam satu kwitansi.
- Nominal ditampilkan dengan pemisah ribuan Indonesia, misalnya `100.000`, tetapi dikirim ke backend sebagai angka.
- Nama penerima mengikuti sesi login yang tervalidasi.
- Backend memeriksa sisa tagihan di dalam Script Lock sebelum menyimpan.
- Menu Edit Pembayaran menyediakan Edit dan Hapus untuk satu baris/rincian transaksi. Penghapusan meminta konfirmasi, mengurangi kembali rekap Syahriyyah tahun aktif bila relevan, menyelaraskan Rekap Pembayaran Lainnya, dan mencatat detail yang dihapus pada sheet Audit Hapus Pembayaran.
- Jika satu kwitansi terdiri dari beberapa rincian, Hapus hanya menghapus rincian yang dipilih; rincian lain pada nomor kwitansi yang sama tetap tersimpan.

## Cara menerapkan ke Google Apps Script
Gunakan kedua file dari branch dan commit yang sama:
1. Salin isi root `Code.gs` ke file script `Code.gs`.
2. Salin isi `apps-script/Index.html` ke file HTML bernama `Index`.
3. Simpan kedua file.
4. Pilih **Deploy → Manage deployments → Edit** pada deployment web app yang sedang digunakan.
5. Pilih **New version**, lalu **Deploy**.
6. Pertahankan URL deployment agar pembungkus PWA tetap mengarah ke aplikasi yang benar.

## Pemeriksaan sebelum deployment
Lakukan uji login, pencarian santri, input Syahriyyah, pembayaran parsial, pembayaran beberapa bulan, pembayaran Lainnya, kwitansi, filter Laporan Transaksi, dan Monitoring Tagihan. Periksa khusus tahun berjalan, tahun pelajaran lampau, bulan belum jatuh tempo, serta pembayaran di muka.

Jangan mencampur `Code.gs` dan `Index.html` dari branch/commit yang berbeda. Pemeriksaan sintaks tidak menggantikan uji transaksi pada spreadsheet produksi.
