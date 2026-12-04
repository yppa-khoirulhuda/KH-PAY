# KH PAY – Google Apps Script source

Folder ini menyimpan halaman utama HTMLService KH PAY. Backend berada pada file `Code.gs` di root repository.

## File utama
- `Code.gs`: autentikasi, hak akses, database, validasi tagihan, dan penyimpanan transaksi.
- `apps-script/Index.html`: tampilan aplikasi, formulir pembayaran, laporan, dan Manajemen Pembayaran.
- `apps-script/logo-khoirulhuda.png`: logo pada halaman login dan header.

KH PAY harus dijalankan melalui Google Apps Script karena halaman menggunakan `google.script.run`. File HTML ini tidak dapat dijalankan sebagai situs statis GitHub Pages.

## Manajemen Pembayaran

Menu Manajemen Pembayaran hanya dapat dibuka oleh Admin Utama dan Admin Yayasan.

### 1. Master Jenis Pembayaran
Admin dapat menambahkan kategori seperti Uang Ujian, Raport, Seragam, Kegiatan, dan kategori lain. Setiap kategori menyimpan:
- Nama pembayaran.
- Skema tagihan: **Bulanan** atau **Sekali Bayar**.
- Tahun pelajaran.
- Tarif umum per santri.
- Status Aktif atau Nonaktif.
- Keterangan.

Tarif umum otomatis berlaku untuk seluruh santri aktif yang tidak memiliki pengecualian tarif. Kategori Aktif pada tahun pelajaran berjalan akan muncul di formulir pembayaran setelah santri dipilih. Kategori Nonaktif tidak dapat dipakai untuk transaksi baru, tetapi tetap tersedia untuk pencarian riwayat dan laporan.

### 2. Tarif Khusus Santri
Admin dapat memberi tarif khusus atau GRATIS untuk satu atau beberapa santri sekaligus. Pada pilihan beberapa santri, tahan Ctrl (Windows) atau Command (Mac) sambil memilih nama. Santri yang tidak diberi pengecualian tetap mengikuti tarif umum.

Untuk menjaga histori keuangan:
- Tarif umum tidak dapat diubah setelah kategori memiliki transaksi.
- Tarif khusus tidak dapat diubah atau dihapus setelah santri memiliki transaksi pada kategori dan tahun tersebut.
- Kategori Syahriyyah inti tidak dapat dinonaktifkan.
- Untuk perubahan kebijakan tarif pada periode baru, buat kategori/tahun pelajaran baru; jangan mengubah catatan tarif yang sudah dipakai transaksi.

### 3. Formulir Pembayaran
Setelah petugas memilih santri, KH PAY memuat kategori pembayaran yang aktif. Setelah kategori dipilih, sistem menampilkan tahun pelajaran, tarif, status, dan sisa tagihan santri. Pembayaran Bulanan menampilkan pilihan bulan; Sekali Bayar menggunakan nominal sesuai sisa tagihan. Validasi sisa tagihan tetap dilakukan di backend sebelum transaksi disimpan.

### 4. Sheet database yang dibuat otomatis
Saat Admin pertama kali membuka menu Manajemen Pembayaran, backend menyiapkan:
- `Master Jenis Pembayaran`
- `Tarif Khusus Pembayaran`

Jangan membuat, menghapus, atau mengganti nama kedua sheet secara manual. Data master dan pengecualian tarif tersimpan di sana. Pembuatan sheet tidak dijalankan oleh proses login/config umum.

## Pembayaran Syahriyyah dan pembayaran lainnya
- Pembayaran Syahriyyah mendukung pembayaran beberapa bulan dalam satu kwitansi.
- Status bulan, pembayaran parsial, dan sisa setiap bulan ditampilkan.
- Bulan yang sudah lunas atau GRATIS tidak dapat dipilih.
- Tunggakan Syahriyyah tahun lama tetap dapat dilunasi selama tercatat pada riwayat yang dikenali sistem.
- Jenis `Lainnya` tetap tersedia untuk biaya bebas yang belum dibuat sebagai kategori master.
- Pembayaran multi-bulan atau multi-item menggunakan satu nomor kwitansi, dengan rincian tersimpan terpisah.
- Penerima transaksi diambil dari sesi login yang tervalidasi.
- Backend memeriksa ulang sisa tagihan di dalam Script Lock untuk mencegah pembayaran ganda atau nominal melebihi sisa.

## Penerapan ke Google Apps Script
Gunakan kedua file dari branch dan commit yang sama:
1. Salin isi file root `Code.gs` ke file script `Code.gs` pada project Google Apps Script.
2. Salin isi `apps-script/Index.html` ke file HTML bernama `Index`.
3. Simpan perubahan.
4. Pilih **Deploy → Manage deployments → Edit → New version → Deploy**.
5. Pertahankan URL deployment yang sedang digunakan agar PWA tetap mengarah ke aplikasi yang benar.
6. Setelah deployment, uji login, Dashboard, pencarian santri, pembayaran Syahriyyah, kategori sekali bayar, laporan, kwitansi, dan menu Manajemen Pembayaran.

Sebelum menerapkan pada aplikasi aktif, pastikan salinan kode dan spreadsheet produksi telah diamankan. Pemeriksaan sintaks tidak menggantikan uji transaksi pada salinan/test spreadsheet.
