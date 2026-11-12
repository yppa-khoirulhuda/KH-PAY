const SPREADSHEET_ID = '1Wn-D_CgKAt7Hwxcuw6zMQfL8lI5nWtm_onh5TY5km9I';
const SOURCE_SHEET = 'Pembayaran Infak';
const HEADER_ROW = 5;       // Baris judul kolom pada file Aa
const FIRST_DATA_ROW = 6;   // Data santri mulai baris 6
const TRANSACTION_SHEET = 'Riwayat Pembayaran';

const MONTH_COLUMNS = {
  'Juli': 7, 'Agustus': 8, 'September': 9, 'Oktober': 10,
  'November': 11, 'Desember': 12, 'Januari': 13, 'Februari': 14,
  'Maret': 15, 'April': 16, 'Mei': 17, 'Juni': 18
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Pembayaran Syahriyyah - Khoirul Huda')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Membaca seluruh baris santri pada sheet Pembayaran Infak.
// Struktur kolom: B=ID, C=Nama, D=Unit, E=Kelas.
function getSantriList() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = ss.getSheetByName(SOURCE_SHEET);
  if (!sh) throw new Error('Sheet "' + SOURCE_SHEET + '" tidak ditemukan.');
  const lastRow = sh.getLastRow();
  if (lastRow < FIRST_DATA_ROW) return [];

  const rows = sh.getRange(FIRST_DATA_ROW, 1, lastRow - FIRST_DATA_ROW + 1, 18).getDisplayValues();
  return rows
    .map((r, i) => ({
      row: FIRST_DATA_ROW + i,
      id: String(r[1] || '').trim(),
      nama: String(r[2] || '').trim(),
      unit: String(r[3] || '').trim(),
      kelas: String(r[4] || '').trim(),
      tarif: Number(String(r[5] || '0').replace(/[^0-9-]/g, '')) || 0
    }))
    .filter(s => s.id && s.nama);
}

function savePayment(data) {
  if (!data) throw new Error('Data pembayaran kosong.');
  ['tanggal','identitas','bulan','nominal','metode','penerima'].forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi semua kolom wajib.');
  });

  const monthCol = MONTH_COLUMNS[data.bulan];
  if (!monthCol) throw new Error('Bulan pembayaran tidak valid.');

  const nominal = Number(data.nominal);
  if (!Number.isFinite(nominal) || nominal <= 0) throw new Error('Nominal harus lebih dari 0.');

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = ss.getSheetByName(SOURCE_SHEET);
  if (!sh) throw new Error('Sheet sumber tidak ditemukan.');

  const santriList = getSantriList();
  const key = String(data.identitas).trim().toLowerCase();
  const santri = santriList.find(s =>
    s.id.toLowerCase() === key || s.nama.toLowerCase() === key
  );
  if (!santri) throw new Error('Santri tidak ditemukan. Pilih ID atau nama dari saran yang muncul.');

  // Tambahkan pembayaran ke kolom bulan yang sesuai pada tabel utama.
  // Jika sebelumnya sudah ada cicilan, nominal baru dijumlahkan.
  const cell = sh.getRange(santri.row, monthCol);
  const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
  cell.setValue(current + nominal);

  // Simpan rincian setiap transaksi agar tanggal, metode, dan penerima tercatat.
  let log = ss.getSheetByName(TRANSACTION_SHEET);
  if (!log) {
    log = ss.insertSheet(TRANSACTION_SHEET);
    log.appendRow(['Waktu Input','Tanggal Pembayaran','ID Santri','Nama Santri',
      'Unit Pendidikan','Kelas','Pembayaran Bulan','Nominal Pembayaran',
      'Metode Pembayaran','Penerima']);
    log.setFrozenRows(1);
    log.getRange('H:H').setNumberFormat('"Rp" #,##0');
  }
  log.appendRow([new Date(), data.tanggal, santri.id, santri.nama, santri.unit,
    santri.kelas, data.bulan, nominal, data.metode, String(data.penerima).trim()]);

  return {
    ok: true,
    message: 'Pembayaran berhasil disimpan dan rekap utama diperbarui.',
    santri: santri.nama,
    bulan: data.bulan,
    totalBulan: current + nominal
  };
}
