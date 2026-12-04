const SPREADSHEET_ID = '1Wn-D_CgKAt7Hwxcuw6zMQfL8lI5nWtm_onh5TY5km9I';
const SOURCE_SHEET = 'Pembayaran Infak';
const FIRST_DATA_ROW = 6;
const TRANSACTION_SHEET = 'Riwayat Pembayaran';
const OTHER_PAYMENT_SHEET = 'Rekap Pembayaran Lainnya';
const STATUS_COL = 23; // Kolom W; S:V sudah dipakai total/tagihan/tunggakan/status lama

const UNITS = [
  'KB Khoirul Huda',
  'MDTA Khoirul Huda',
  'SMP IT Khoirul Huda',
  'SMA IT Khoirul Huda',
  'Pondok Pesantren'
];

const MONTH_COLUMNS = {
  'Juli': 7, 'Agustus': 8, 'September': 9, 'Oktober': 10,
  'November': 11, 'Desember': 12, 'Januari': 13, 'Februari': 14,
  'Maret': 15, 'April': 16, 'Mei': 17, 'Juni': 18
};

function getSpreadsheet_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}


const ADMIN_EMAIL = 'yppakhoirulhuda@gmail.com';
const USER_SHEET = 'Pengguna KH PAY';
const SESSION_SECONDS = 21600;
const API_ACTIONS = {
  getAppConfig: getAppConfig_, getSantriList: getSantriList_, getStudentDirectory: getStudentDirectory_,
  addSantri: addSantri_, updateSantri: updateSantri_, setSantriStatus: setSantriStatus_,
  savePayment: savePayment_, importLegacyMonthlyPayments: importLegacyMonthlyPayments_,
  getDashboardData: getDashboardData_, getReportData: getReportData_,
  getPaymentStatusReport: getPaymentStatusReport_, getStudentUnpaidAcademicYear: getStudentUnpaidAcademicYear_, getEditablePayments: getEditablePayments_,
  updatePayment: updatePayment_, deletePayment: deletePayment_
};
function getUserSheet_(){
  const ss=getSpreadsheet_(); let sh=ss.getSheetByName(USER_SHEET);
  if(!sh){
    sh=ss.insertSheet(USER_SHEET);
    sh.appendRow(['Email','Nama','Role','Salt','Password Hash','Status','Dibuat','Unit']);
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < 8) {
    sh.getRange(1,8).setValue('Unit');
  }
  return sh;
}
function hashPassword_(password,salt){
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(salt)+'|'+String(password),Utilities.Charset.UTF_8);
  return bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
}
// Jalankan SATU KALI dari editor Apps Script untuk membuat Admin Utama.
function initializeFirstAdmin(){
  const sh=getUserSheet_();
  const values=sh.getDataRange().getDisplayValues();
  if(values.slice(1).some(r=>String(r[0]).toLowerCase()===ADMIN_EMAIL)) throw new Error('Akun Admin Utama sudah dibuat.');
  const temp='KH-'+Utilities.getUuid().replace(/-/g,'').slice(0,5)+'-'+Utilities.getUuid().replace(/-/g,'').slice(0,5)+'!';
  const salt=Utilities.getUuid();
  sh.appendRow([ADMIN_EMAIL,'Admin Utama Yayasan','Admin Utama',salt,hashPassword_(temp,salt),'Aktif',new Date()]);
  Logger.log('EMAIL ADMIN: '+ADMIN_EMAIL);
  Logger.log('KATA SANDI SEMENTARA: '+temp);
  return {email:ADMIN_EMAIL,passwordSementara:temp,pesan:'Simpan kata sandi sementara ini. Setelah login, segera ganti kata sandi.'};
}
function authLogin(email,password){
  email=String(email||'').trim().toLowerCase(); password=String(password||'');
  if(!email||!password) throw new Error('Masukkan email dan kata sandi.');
  const cache=CacheService.getScriptCache(), key='login:'+email;
  const attempts=Number(cache.get(key)||0); if(attempts>=6) throw new Error('Terlalu banyak percobaan. Coba kembali 10 menit lagi.');
  const sh=getUserSheet_(), rows=sh.getDataRange().getValues();
  const row=rows.findIndex((r,i)=>i>0&&String(r[0]).toLowerCase()===email);
  if(row<0){cache.put(key,String(attempts+1),600);throw new Error('Email atau kata sandi tidak sesuai.');}
  const u=rows[row];
  if(String(u[5])!=='Aktif'||hashPassword_(password,u[3])!==String(u[4])){cache.put(key,String(attempts+1),600);throw new Error('Email atau kata sandi tidak sesuai.');}
  cache.remove(key);
  const token=Utilities.getUuid()+Utilities.getUuid();
  cache.put('session:'+token,JSON.stringify({email:u[0],nama:u[1],role:u[2],unit:String(u[7]||'')}),SESSION_SECONDS);
  return {ok:true,token, user:{email:u[0],nama:u[1],role:u[2],unit:String(u[7]||'')}};
}
function authLogout(token){if(token)CacheService.getScriptCache().remove('session:'+token);return {ok:true};}
function authChangePassword(token,oldPassword,newPassword){
  const user=getSession_(token); newPassword=String(newPassword||'');
  if(newPassword.length<10) throw new Error('Kata sandi baru minimal 10 karakter.');
  const sh=getUserSheet_(), rows=sh.getDataRange().getValues();
  const i=rows.findIndex((r,n)=>n>0&&String(r[0]).toLowerCase()===user.email.toLowerCase());
  if(i<1||hashPassword_(oldPassword,rows[i][3])!==String(rows[i][4])) throw new Error('Kata sandi lama tidak sesuai.');
  const salt=Utilities.getUuid(); sh.getRange(i+1,4,1,2).setValues([[salt,hashPassword_(newPassword,salt)]]);
  return {ok:true,message:'Kata sandi berhasil diganti.'};
}
const KH_ROLES = ['Admin Yayasan','Bendahara','Kepala Unit','Operator Unit'];
function requireAdminUtama_(user){
  if(!user || user.role!=='Admin Utama') throw new Error('Hanya Admin Utama yang boleh mengelola akun pengguna.');
}
function getUsers_(user){
  requireAdminUtama_(user);
  const sh=getUserSheet_(), rows=sh.getDataRange().getDisplayValues();
  return rows.slice(1).filter(r=>r[0]).map(r=>({
    email:String(r[0]),nama:String(r[1]),role:String(r[2]),
    status:String(r[5]),dibuat:String(r[6]),unit:String(r[7]||'')
  }));
}
function createUser_(user,data){
  requireAdminUtama_(user);
  data=data||{};
  const email=String(data.email||'').trim().toLowerCase();
  const nama=String(data.nama||'').trim();
  const role=String(data.role||'').trim();
  const unit=String(data.unit||'').trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Alamat email tidak valid.');
  if(!nama) throw new Error('Nama pengguna wajib diisi.');
  if(!KH_ROLES.includes(role)) throw new Error('Pilih peran pengguna yang tersedia.');
  const unitRole=(role==='Kepala Unit'||role==='Operator Unit');
  if(unitRole && !UNITS.includes(unit)) throw new Error('Pilih unit pendidikan untuk peran ini.');
  if(!unitRole && unit) throw new Error('Unit hanya diisi untuk Kepala Unit atau Operator Unit.');
  const sh=getUserSheet_(), rows=sh.getDataRange().getValues();
  if(rows.slice(1).some(r=>String(r[0]||'').toLowerCase()===email)) throw new Error('Email tersebut sudah terdaftar.');
  const temp='KH-'+Utilities.getUuid().replace(/-/g,'').slice(0,6)+'-'+Utilities.getUuid().replace(/-/g,'').slice(0,6)+'!';
  const salt=Utilities.getUuid();
  sh.appendRow([email,nama,role,salt,hashPassword_(temp,salt),'Aktif',new Date(),unit]);
  return {ok:true,email,nama,role,unit,passwordSementara:temp,message:'Akun berhasil dibuat. Berikan kata sandi sementara secara pribadi dan minta pengguna segera menggantinya.'};
}
function setUserStatus_(user,email,status){
  requireAdminUtama_(user);
  email=String(email||'').trim().toLowerCase();
  if(!['Aktif','Nonaktif'].includes(status)) throw new Error('Status akun tidak valid.');
  if(email===ADMIN_EMAIL && status!=='Aktif') throw new Error('Akun Admin Utama tidak boleh dinonaktifkan dari menu ini.');
  const sh=getUserSheet_(), rows=sh.getDataRange().getValues();
  const i=rows.findIndex((r,n)=>n>0&&String(r[0]||'').toLowerCase()===email);
  if(i<1) throw new Error('Pengguna tidak ditemukan.');
  sh.getRange(i+1,6).setValue(status);
  return {ok:true,message:'Status akun '+email+' diubah menjadi '+status+'.'};
}
function unitCheck_(user,studentId){
  if(!user || !['Kepala Unit','Operator Unit'].includes(user.role)) return;
  const student=getAllSantri_().find(s=>String(s.id)===String(studentId));
  if(!student || student.unit!==user.unit) throw new Error('Akses dibatasi untuk unit '+user.unit+'.');
}
function getDashboardDataForUnit_(unit){
  const students=getAllSantri_().filter(s=>s.unit===unit);
  const ss=getSpreadsheet_(), log=ss.getSheetByName(TRANSACTION_SHEET);
  const rows=log&&log.getLastRow()>=2?log.getRange(2,1,log.getLastRow()-1,14).getValues().filter(r=>String(r[4]||'')===unit):[];
  const totalPenerimaan=rows.reduce((sum,r)=>sum+(Number(r[7])||0),0);
  return {
    totalSantri:students.filter(s=>s.status.toLowerCase()==='aktif').length,
    totalNonaktif:students.filter(s=>s.status.toLowerCase()!=='aktif').length,
    totalTransaksi:countUniqueReceipts_(rows),totalPenerimaan,
    syahriyyah:rows.filter(r=>String(r[10]||'')==='Pembayaran Syahriyyah').reduce((sum,r)=>sum+(Number(r[7])||0),0),
    lainnya:rows.filter(r=>String(r[10]||'')==='Lainnya').reduce((sum,r)=>sum+(Number(r[7])||0),0)
  };
}

function getSession_(token){
  const raw=token&&CacheService.getScriptCache().get('session:'+token);
  if(!raw) throw new Error('Sesi berakhir. Silakan login kembali.');
  return JSON.parse(raw);
}
function apiCall(token,action,args){
  const user=getSession_(token);
  action=String(action||''); args=Array.isArray(args)?args:[];
  // Nama penerima diambil dari sesi login yang tervalidasi, bukan dari isian browser.
  if (action === 'savePayment' && args[0]) {
    args[0] = Object.assign({}, args[0], {penerima: String(user.nama || user.email || '').trim()});
  }
  if(action==='getUsers') return getUsers_(user);
  if(action==='createUser') return createUser_(user,args[0]);
  if(action==='setUserStatus') return setUserStatus_(user,args[0],args[1]);

  const adminRoles=['Admin Utama','Admin Yayasan'];
  const financeRoles=['Admin Utama','Admin Yayasan','Bendahara'];
  const unitReadRoles=['Kepala Unit','Operator Unit'];
  const unitWriteRoles=['Operator Unit'];
  const financeActions=['getAppConfig','getSantriList','getStudentDirectory','getDashboardData','getReportData','getPaymentStatusReport','getStudentUnpaidAcademicYear','getEditablePayments','savePayment','updatePayment','deletePayment'];
  const unitActions=['getAppConfig','getSantriList','getStudentDirectory','getDashboardData','getReportData','getPaymentStatusReport','getStudentUnpaidAcademicYear','getEditablePayments','addSantri','updateSantri','setSantriStatus','savePayment','updatePayment','deletePayment'];
  if(adminRoles.includes(user.role)) {
    // Admin Yayasan dapat mengelola operasional, tetapi pengelolaan akun hanya Admin Utama.
  } else if(user.role==='Bendahara') {
    if(!financeActions.includes(action)) throw new Error('Peran Bendahara tidak memiliki izin untuk menu ini.');
  } else if(unitReadRoles.includes(user.role)) {
    if(!unitActions.includes(action)) throw new Error('Peran '+user.role+' tidak memiliki izin untuk menu ini.');
    if(user.role==='Kepala Unit' && ['addSantri','updateSantri','setSantriStatus','savePayment','updatePayment','deletePayment'].includes(action)) {
      throw new Error('Kepala Unit memiliki akses baca dan pemantauan. Perubahan data dilakukan Operator Unit.');
    }
    if(!user.unit || !UNITS.includes(user.unit)) throw new Error('Unit akun belum diatur. Hubungi Admin Utama.');
  } else {
    throw new Error('Peran akun tidak dikenali atau tidak memiliki akses KH PAY.');
  }

  if(user.role==='Operator Unit'){
    if(action==='getSantriList'||action==='getStudentDirectory'){
      return API_ACTIONS[action]().filter(s=>s.unit===user.unit);
    }
    if(action==='getDashboardData') return getDashboardDataForUnit_(user.unit);
    if(action==='getReportData'){
      args[0]=Object.assign({},args[0]||{},{unit:user.unit});
    }
    if(action==='getPaymentStatusReport'){
      args[0]=Object.assign({},args[0]||{},{unit:user.unit});
    }
    if(action==='getStudentUnpaidAcademicYear') unitCheck_(user,args[0]);
    if(action==='getEditablePayments') return API_ACTIONS[action]().filter(r=>r.unit===user.unit);
    if(action==='addSantri'){
      args[0]=Object.assign({},args[0]||{},{unit:user.unit});
    }
    if(action==='updateSantri'||action==='setSantriStatus'){
      const id=action==='setSantriStatus'?args[0]:args[0]&&args[0].id;
      unitCheck_(user,id);
      if(action==='updateSantri' && String(args[0].unit||'')!==user.unit) throw new Error('Operator hanya dapat mengelola santri di unitnya.');
    }
    if(action==='savePayment'){
      const key=String(args[0]&&args[0].identitas||'').trim().toLowerCase();
      const student=getAllSantri_().find(s=>s.id.toLowerCase()===key||s.nama.toLowerCase()===key);
      if(!student||student.unit!==user.unit) throw new Error('Pembayaran hanya dapat dicatat untuk santri di unit akun.');
    }
    if(action==='updatePayment'){
      const row=Number(args[0]&&args[0].row);
      const log=getSpreadsheet_().getSheetByName(TRANSACTION_SHEET);
      if(!log||row<2||row>log.getLastRow()) throw new Error('Transaksi tidak ditemukan.');
      const old=log.getRange(row,1,1,13).getValues()[0];
      if(String(old[4]||'')!==user.unit) throw new Error('Transaksi di luar unit akun tidak dapat diedit.');
      const key=String(args[0].identitas||'').trim().toLowerCase();
      const student=getAllSantri_().find(s=>s.id.toLowerCase()===key||s.nama.toLowerCase()===key);
      if(!student||student.unit!==user.unit) throw new Error('Santri tujuan berada di luar unit akun.');
    }
    if(action==='deletePayment'){
      const row=Number(args[0]&&args[0].row);
      const log=getSpreadsheet_().getSheetByName(TRANSACTION_SHEET);
      if(!log||!Number.isInteger(row)||row<2||row>log.getLastRow()) throw new Error('Transaksi tidak ditemukan.');
      const old=log.getRange(row,1,1,14).getValues()[0];
      if(String(old[4]||'')!==user.unit) throw new Error('Transaksi di luar unit akun tidak dapat dihapus.');
    }
  }
  const fn=API_ACTIONS[action]; if(!fn) throw new Error('Aksi tidak diizinkan.');
  return fn.apply(null,args);
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Sistem Administrasi Santri - Yayasan Pondok Pesantren Al-Qur’an Khoirul Huda')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getSourceSheet_() {
  const sh = getSpreadsheet_().getSheetByName(SOURCE_SHEET);
  if (!sh) throw new Error('Sheet "' + SOURCE_SHEET + '" tidak ditemukan.');
  if (!String(sh.getRange(5, STATUS_COL).getValue()).trim()) {
    sh.getRange(5, STATUS_COL).setValue('Status Santri');
  }
  return sh;
}

function getDefaultAcademicYear_() {
  const sh = getSourceSheet_();
  const header = String(sh.getRange(3, 1).getDisplayValue() || '');
  const match = header.match(/(20\d{2})\s*[-–/]\s*(20\d{2})/);
  if (match) return match[1] + '/' + match[2];
  const now = new Date();
  const y = Number(Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy'));
  const m = Number(Utilities.formatDate(now, Session.getScriptTimeZone(), 'M'));
  const start = m >= 7 ? y : y - 1;
  return start + '/' + (start + 1);
}

function getAppConfig_() {
  const current = getDefaultAcademicYear_();
  const start = Number(current.split('/')[0]);
  const years = [];
  for (let y = start - 2; y <= start + 5; y++) years.push(y + '/' + (y + 1));
  return {defaultYear: current, years, units: UNITS};
}

function getAllSantri_() {
  const sh = getSourceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < FIRST_DATA_ROW) return [];

  const rows = sh.getRange(FIRST_DATA_ROW, 1, lastRow - FIRST_DATA_ROW + 1, STATUS_COL).getDisplayValues();
  return rows.map((r, i) => ({
    row: FIRST_DATA_ROW + i,
    id: String(r[1] || '').trim(),
    nama: String(r[2] || '').trim(),
    unit: String(r[3] || '').trim(),
    kelas: String(r[4] || '').trim(),
    tarif: Number(String(r[5] || '0').replace(/[^0-9-]/g, '')) || 0,
    status: String(r[22] || '').trim() || 'Aktif'
  })).filter(s => s.id && s.nama);
}

// Daftar aktif untuk pilihan pada formulir pembayaran.
function getSantriList_() {
  return getAllSantri_().filter(s => s.status.toLowerCase() === 'aktif')
    .map(({row, id, nama, unit, kelas, tarif}) => ({row, id, nama, unit, kelas, tarif}));
}

// Daftar lengkap untuk menu Data Santri.
function getStudentDirectory_() {
  return getAllSantri_().sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

function addSantri_(data) {
  validateSantri_(data, true);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSourceSheet_();
    const all = getAllSantri_();
    const id = String(data.id).trim();
    if (all.some(s => s.id.toLowerCase() === id.toLowerCase())) {
      throw new Error('ID Santri sudah digunakan. Gunakan ID yang berbeda.');
    }
    if (!UNITS.includes(String(data.unit).trim())) {
      throw new Error('Unit pendidikan tidak sesuai pilihan yang tersedia.');
    }

    const row = Math.max(sh.getLastRow() + 1, FIRST_DATA_ROW);
    sh.getRange(row, 2, 1, 5).setValues([[
      id, String(data.nama).trim(), String(data.unit).trim(),
      String(data.kelas).trim(), Number(data.tarif) || 0
    ]]);
    sh.getRange(row, STATUS_COL).setValue('Aktif');
    return {ok: true, message: 'Data santri berhasil ditambahkan.', id};
  } finally {
    lock.releaseLock();
  }
}

function updateSantri_(data) {
  validateSantri_(data, false);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSourceSheet_();
    const santri = getAllSantri_().find(s => s.id === String(data.id).trim());
    if (!santri) throw new Error('Data santri tidak ditemukan.');
    if (!UNITS.includes(String(data.unit).trim())) {
      throw new Error('Unit pendidikan tidak sesuai pilihan yang tersedia.');
    }
    sh.getRange(santri.row, 3, 1, 4).setValues([[
      String(data.nama).trim(), String(data.unit).trim(),
      String(data.kelas).trim(), Number(data.tarif) || 0
    ]]);
    return {ok: true, message: 'Data santri berhasil diperbarui.'};
  } finally {
    lock.releaseLock();
  }
}

function setSantriStatus_(id, status) {
  const valid = ['Aktif', 'Nonaktif'];
  if (!valid.includes(status)) throw new Error('Status santri tidak valid.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = getSourceSheet_();
    const santri = getAllSantri_().find(s => s.id === String(id).trim());
    if (!santri) throw new Error('Data santri tidak ditemukan.');
    sh.getRange(santri.row, STATUS_COL).setValue(status);
    return {ok: true, message: 'Status santri diubah menjadi ' + status + '.'};
  } finally {
    lock.releaseLock();
  }
}

function validateSantri_(data, requireId) {
  if (!data) throw new Error('Data santri kosong.');
  const required = requireId ? ['id', 'nama', 'unit', 'kelas'] : ['id', 'nama', 'unit', 'kelas'];
  required.forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi data santri.');
  });
  const tarif = Number(data.tarif || 0);
  if (!Number.isFinite(tarif) || tarif < 0) throw new Error('Tarif harus berupa angka nol atau lebih.');
}

function ensureTransactionSheet_(ss) {
  let log = ss.getSheetByName(TRANSACTION_SHEET);
  if (!log) {
    log = ss.insertSheet(TRANSACTION_SHEET);
    log.appendRow([
      'Waktu Input', 'Tanggal Pembayaran', 'ID Santri', 'Nama Santri',
      'Unit Pendidikan', 'Kelas', 'Pembayaran Bulan', 'Nominal Pembayaran',
      'Metode Pembayaran', 'Penerima', 'Jenis Pembayaran', 'Keterangan', 'Tahun Pelajaran', 'Nomor Kwitansi'
    ]);
    log.setFrozenRows(1);
  } else {
    if (!String(log.getRange(1, 11).getValue()).trim()) log.getRange(1, 11).setValue('Jenis Pembayaran');
    if (!String(log.getRange(1, 12).getValue()).trim()) log.getRange(1, 12).setValue('Keterangan');
    if (!String(log.getRange(1, 13).getValue()).trim()) log.getRange(1, 13).setValue('Tahun Pelajaran');
    if (!String(log.getRange(1, 14).getValue()).trim()) log.getRange(1, 14).setValue('Nomor Kwitansi');
  }
  return log;
}

function getOrCreateOtherPaymentSheet_(ss, log) {
  let recap = ss.getSheetByName(OTHER_PAYMENT_SHEET);

  if (!recap) {
    recap = ss.insertSheet(OTHER_PAYMENT_SHEET);
    recap.getRange(1, 1).setValue('REKAP PEMBAYARAN LAINNYA');
    recap.getRange(2, 1).setValue('TOTAL PENERIMAAN');
    recap.getRange(2, 2).setFormula('=SUM(G5:G)');
    recap.getRange(4, 1, 1, 10).setValues([[
      'Tanggal Pembayaran', 'ID Santri', 'Nama Santri', 'Unit Pendidikan',
      'Kelas', 'Jenis Pembayaran', 'Nominal (Rp)', 'Metode Pembayaran',
      'Penerima', 'Nomor Kwitansi'
    ]]);
    recap.setFrozenRows(4);

    if (log && log.getLastRow() >= 2) {
      const oldRows = log.getRange(2, 1, log.getLastRow() - 1, 14).getValues();
      const migrated = oldRows.filter(r => String(r[10] || '').trim() === 'Lainnya')
        .map(r => [r[1], r[2], r[3], r[4], r[5], r[11], r[7], r[8], r[9], r[13] || '']);
      if (migrated.length) recap.getRange(5, 1, migrated.length, 10).setValues(migrated);
    }
  } else {
    if (recap.getMaxColumns() < 10) recap.insertColumnsAfter(recap.getMaxColumns(), 10 - recap.getMaxColumns());
    recap.getRange(4, 6).setValue('Jenis Pembayaran');
    recap.getRange(4, 10).setValue('Nomor Kwitansi');
  }

  formatOtherPaymentSheet_(recap);
  return recap;
}

function formatOtherPaymentSheet_(recap) {
  recap.getRange('B2').setNumberFormat('"Rp" #,##0');
  recap.getRange('G:G').setNumberFormat('"Rp" #,##0');
  // Judul tetap di A1; tidak menggabungkan ulang sel agar aman saat transaksi berikutnya.
  recap.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  recap.getRange(2, 1, 1, 2).setFontWeight('bold');
  recap.getRange(4, 1, 1, 10).setFontWeight('bold').setBackground('#176b42').setFontColor('#ffffff');
  recap.autoResizeColumns(1, 10);
}

function savePayment_(data) {
  if (!data) throw new Error('Data pembayaran kosong.');
  const jenis = String(data.jenisPembayaran || '').trim();
  const isSyahriyyah = jenis === 'Pembayaran Syahriyyah';
  const isLainnya = jenis === 'Lainnya';
  if (!isSyahriyyah && !isLainnya) throw new Error('Pilih jenis pembayaran terlebih dahulu.');

  ['tanggal', 'identitas', 'metode', 'penerima', 'tahunPelajaran'].forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi semua kolom wajib.');
  });

  const tahunPelajaran = String(data.tahunPelajaran || '').trim();
  if (!/^20\d{2}\/20\d{2}$/.test(tahunPelajaran)) throw new Error('Pilih tahun pelajaran yang valid.');
  const keterangan = String(data.keterangan || '').trim();
  let rincianLainnya = [];

  let allocations = [];
  let nominal = 0;
  if (isSyahriyyah) {
    if (Array.isArray(data.rincianBulan) && data.rincianBulan.length) {
      allocations = data.rincianBulan.map(item => ({
        bulan: String(item && item.bulan || '').trim(),
        nominal: Number(item && item.nominal)
      }));
    } else {
      // Kompatibilitas dengan formulir lama yang hanya mengirim satu bulan.
      const legacyMonth = String(data.bulan || '').trim();
      allocations = [{bulan: legacyMonth, nominal: Number(data.nominal)}];
    }

    if (!allocations.length) throw new Error('Pilih minimal satu bulan Syahriyyah.');
    const seenMonths = {};
    allocations.forEach(item => {
      if (!MONTH_COLUMNS[item.bulan]) throw new Error('Bulan pembayaran tidak valid: ' + item.bulan);
      if (seenMonths[item.bulan]) throw new Error('Bulan ' + item.bulan + ' dipilih lebih dari satu kali.');
      seenMonths[item.bulan] = true;
      if (!Number.isFinite(item.nominal) || item.nominal <= 0) {
        throw new Error('Nominal untuk bulan ' + item.bulan + ' harus lebih dari 0.');
      }
      nominal += item.nominal;
    });
  } else {
    if (Array.isArray(data.rincianLainnya) && data.rincianLainnya.length) {
      if (data.rincianLainnya.length > 30) throw new Error('Maksimal 30 jenis pembayaran dalam satu kwitansi.');
      rincianLainnya = data.rincianLainnya.map(item => ({
        jenis: String(item && (item.jenis || item.keterangan || item.nama) || '').trim(),
        nominal: Number(item && item.nominal)
      }));
    } else {
      // Kompatibilitas dengan formulir lama: satu keterangan dan satu nominal.
      rincianLainnya = [{jenis: keterangan, nominal: Number(data.nominal)}];
    }

    if (!rincianLainnya.length) throw new Error('Tambahkan minimal satu jenis pembayaran lainnya.');
    const seenTypes = {};
    rincianLainnya.forEach(item => {
      if (!item.jenis) throw new Error('Nama jenis pembayaran lainnya wajib diisi.');
      if (item.jenis.length > 120) throw new Error('Nama jenis pembayaran maksimal 120 karakter.');
      if (!Number.isFinite(item.nominal) || item.nominal <= 0) {
        throw new Error('Nominal untuk ' + item.jenis + ' harus lebih dari 0.');
      }
      const duplicateKey = item.jenis.toLowerCase();
      if (seenTypes[duplicateKey]) throw new Error('Jenis pembayaran "' + item.jenis + '" tercantum lebih dari satu kali. Gabungkan nominalnya dalam satu baris.');
      seenTypes[duplicateKey] = true;
      nominal += item.nominal;
    });
  }

  const ss = getSpreadsheet_();
  const sh = getSourceSheet_();
  const key = String(data.identitas).trim().toLowerCase();
  const santri = getSantriList_().find(s => s.id.toLowerCase() === key || s.nama.toLowerCase() === key);
  if (!santri) throw new Error('Santri tidak ditemukan atau berstatus Nonaktif.');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const defaultYear = getDefaultAcademicYear_();
    const updatesCurrentYearSummary = isSyahriyyah && tahunPelajaran === defaultYear;

    // Periksa ulang status bulan di dalam lock. Ini mencegah dua petugas
    // menyimpan bulan yang sama hampir bersamaan (double payment).
    let balancesByMonth = {};
    if (isSyahriyyah) {
      const statusReport = getPaymentStatusReport_({
        tahunPelajaran: tahunPelajaran,
        jenis: 'Pembayaran Syahriyyah'
      });
      const studentStatus = (statusReport.rows || []).find(row => String(row.id) === String(santri.id));
      if (!studentStatus) throw new Error('Status pembayaran santri tidak ditemukan. Muat ulang data santri.');

      (studentStatus.rincianBulan || []).forEach(monthRow => {
        balancesByMonth[monthRow.bulan] = {
          dibayar: Number(monthRow.nominalSyahriyyah) || 0,
          tarif: Number(studentStatus.tarif) || 0
        };
      });

      allocations.forEach(item => {
        const balance = balancesByMonth[item.bulan] || {dibayar: 0, tarif: Number(santri.tarif) || 0};
        const tariff = Number(balance.tarif) || 0;
        const paid = Number(balance.dibayar) || 0;
        if (tariff <= 0) {
          throw new Error('Bulan ' + item.bulan + ' tidak dapat dibayar karena santri tercatat GRATIS.');
        }
        if (paid >= tariff) {
          throw new Error('Pembayaran ' + item.bulan + ' sudah LUNAS. Bulan tersebut tidak dapat dibayar kembali.');
        }
        const remaining = Math.max(0, tariff - paid);
        if (item.nominal > remaining) {
          throw new Error('Nominal ' + item.bulan + ' melebihi sisa tagihan. Sisa yang harus dibayar: Rp ' + remaining.toLocaleString('id-ID') + '.');
        }
      });
    }

    const log = ensureTransactionSheet_(ss);
    const receiptDate = String(data.tanggal).replace(/-/g, '');
    const receiptPrefix = 'KH-' + receiptDate + '-';
    const existingNos = log.getLastRow() >= 2
      ? log.getRange(2, 14, log.getLastRow()-1, 1).getDisplayValues().flat()
      : [];
    const usedReceiptNos = [...new Set(existingNos.filter(v => String(v).startsWith(receiptPrefix)))];
    const dailySeq = usedReceiptNos.length + 1;
    const nomorKwitansi = receiptPrefix + String(dailySeq).padStart(4, '0');
    const nextRow = log.getLastRow() + 1;
    const receiver = String(data.penerima).trim();

    const transactionRows = isSyahriyyah
      ? allocations.map(item => [
          new Date(), data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
          item.bulan, item.nominal, data.metode, receiver,
          jenis, '', tahunPelajaran, nomorKwitansi
        ])
      : rincianLainnya.map(item => [
          new Date(), data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
          '', item.nominal, data.metode, receiver,
          jenis, item.jenis, tahunPelajaran, nomorKwitansi
        ]);

    const sourceOriginals = [];
    let recap = null;
    let recapStartRow = 0;
    try {
      // Simpan setiap alokasi sebagai baris bulanan terpisah, dengan satu nomor kwitansi
      // yang sama untuk satu kali pembayaran beberapa bulan.
      log.getRange(nextRow, 1, transactionRows.length, 14).setValues(transactionRows);
      log.getRange('H:H').setNumberFormat('"Rp" #,##0');

      if (updatesCurrentYearSummary) {
        allocations.forEach(item => {
          const col = MONTH_COLUMNS[item.bulan];
          const cell = sh.getRange(santri.row, col);
          const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
          sourceOriginals.push({cell, value: current});
          cell.setValue(current + item.nominal);
        });
      }

      if (isLainnya) {
        recap = getOrCreateOtherPaymentSheet_(ss, log);
        recapStartRow = recap.getLastRow() + 1;
        const recapRows = rincianLainnya.map(item => [
          data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
          item.jenis, item.nominal, data.metode, receiver, nomorKwitansi
        ]);
        recap.getRange(recapStartRow, 1, recapRows.length, 10).setValues(recapRows);
        formatOtherPaymentSheet_(recap);
      }
    } catch (writeError) {
      sourceOriginals.forEach(original => {
        try { original.cell.setValue(original.value); } catch (rollbackError) {}
      });
      try { log.deleteRows(nextRow, transactionRows.length); } catch (rollbackLogError) {}
      if (recap && recapStartRow && recap.getLastRow() >= recapStartRow) {
        try {
          const rollbackCount = Math.min(transactionRows.length, recap.getLastRow() - recapStartRow + 1);
          if (rollbackCount > 0) recap.deleteRows(recapStartRow, rollbackCount);
        } catch (rollbackRecapError) {}
      }
      throw writeError;
    }

    const monthNames = allocations.map(item => item.bulan);
    return {
      ok: true,
      message: isSyahriyyah
        ? (updatesCurrentYearSummary
          ? 'Pembayaran Syahriyyah berhasil disimpan dan rekap utama diperbarui.'
          : 'Pembayaran Syahriyyah berhasil disimpan ke riwayat tahun pelajaran ' + tahunPelajaran + '. Rekap utama hanya untuk tahun ' + defaultYear + '.')
        : 'Pembayaran Lainnya berhasil disimpan ke rekap khusus.',
      santri: santri.nama, jenisPembayaran: jenis, nomorKwitansi, idSantri: santri.id, unit: santri.unit, kelas: santri.kelas,
      bulan: isSyahriyyah ? monthNames.join(', ') : '',
      bulanList: isSyahriyyah ? monthNames : [],
      rincianBulan: isSyahriyyah ? allocations : [],
      rincianLainnya: isLainnya ? rincianLainnya : [],
      totalNominal: nominal,
      totalBulan: updatesCurrentYearSummary && allocations.length === 1
        ? Number(balancesByMonth[allocations[0].bulan].dibayar) + allocations[0].nominal
        : null,
      tahunPelajaran
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Impor pembayaran Syahriyyah lama dari kolom Juli-Juni ke Riwayat Pembayaran.
 * Tanggal dan metode transaksi lama tidak tersedia di file sumber, sehingga
 * kolom tanggal dikosongkan dan keterangannya diberi label migrasi.
 * Aman dijalankan ulang: hanya selisih yang belum tercatat yang akan diimpor.
 */
function importLegacyMonthlyPayments_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSpreadsheet_();
    const source = getSourceSheet_();
    const log = ensureTransactionSheet_(ss);

    const lastRow = source.getLastRow();
    if (lastRow < FIRST_DATA_ROW) {
      return {ok: true, imported: 0, skipped: 0, conflicts: 0, total: 0,
        message: 'Belum ada data santri untuk diimpor.'};
    }

    const sourceRows = source.getRange(
      FIRST_DATA_ROW, 1, lastRow - FIRST_DATA_ROW + 1, 18
    ).getValues();

    const existingRows = log.getLastRow() >= 2
      ? log.getRange(2, 1, log.getLastRow() - 1, 13).getValues()
      : [];

    // Jumlah transaksi Syahriyyah yang sudah tercatat per ID santri dan bulan.
    const alreadyRecorded = {};
    const sourceYear = getDefaultAcademicYear_();
    existingRows.forEach(r => {
      const id = String(r[2] || '').trim();
      const month = String(r[6] || '').trim();
      let type = String(r[10] || '').trim();
      if (!type && MONTH_COLUMNS[month]) type = 'Pembayaran Syahriyyah';
      if (id && MONTH_COLUMNS[month] && type === 'Pembayaran Syahriyyah') {
        const year = String(r[12] || sourceYear).trim();
        const key = id + '|' + month + '|' + year;
        alreadyRecorded[key] = (alreadyRecorded[key] || 0) + (Number(r[7]) || 0);
      }
    });

    const rowsToAppend = [];
    let skipped = 0;
    let conflicts = 0;
    let totalImported = 0;

    sourceRows.forEach(r => {
      const id = String(r[1] || '').trim();
      const name = String(r[2] || '').trim();
      if (!id || !name) return;

      const unit = String(r[3] || '').trim();
      const kelas = String(r[4] || '').trim();

      Object.keys(MONTH_COLUMNS).forEach(month => {
        const col = MONTH_COLUMNS[month];
        const raw = r[col - 1];
        const amount = typeof raw === 'number'
          ? raw
          : Number(String(raw || '').replace(/[^0-9.-]/g, ''));

        if (!Number.isFinite(amount) || amount <= 0) return;

        const key = id + '|' + month + '|' + sourceYear;
        const recorded = alreadyRecorded[key] || 0;
        const delta = amount - recorded;

        if (delta <= 0) {
          skipped++;
          if (delta < 0) conflicts++;
          return;
        }

        rowsToAppend.push([
          new Date(),             // waktu proses impor
          '',                     // tanggal pembayaran asli tidak tersedia
          id,
          name,
          unit,
          kelas,
          month,
          delta,
          'Data lama / tidak tercatat',
          'Migrasi database',
          'Pembayaran Syahriyyah',
          'Migrasi data lama. Tanggal dan metode pembayaran asli tidak tersedia.',
          sourceYear
        ]);

        alreadyRecorded[key] = recorded + delta;
        totalImported += delta;
      });
    });

    if (rowsToAppend.length) {
      const start = log.getLastRow() + 1;
      log.getRange(start, 1, rowsToAppend.length, 13).setValues(rowsToAppend);
      log.getRange('H:H').setNumberFormat('"Rp" #,##0');
    }

    return {
      ok: true,
      imported: rowsToAppend.length,
      skipped,
      conflicts,
      total: totalImported,
      message: rowsToAppend.length
        ? 'Impor pembayaran lama selesai. Data dimasukkan ke Riwayat Pembayaran.'
        : 'Tidak ada pembayaran baru yang perlu diimpor. Data mungkin sudah tercatat.'
    };
  } finally {
    lock.releaseLock();
  }
}

function countUniqueReceipts_(rows) {
  const unique = new Set();
  (rows || []).forEach((row, index) => {
    const receipt = String(row[13] || '').trim();
    unique.add(receipt || ('ROW-' + index));
  });
  return unique.size;
}

function getDashboardData_() {
  const students = getAllSantri_();
  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  let rows = [];
  if (log && log.getLastRow() >= 2) rows = log.getRange(2, 1, log.getLastRow() - 1, 14).getValues();

  const totalPenerimaan = rows.reduce((sum, r) => sum + (Number(r[7]) || 0), 0);
  const syahriyyah = rows.filter(r => String(r[10] || '') === 'Pembayaran Syahriyyah')
    .reduce((sum, r) => sum + (Number(r[7]) || 0), 0);
  const lainnya = rows.filter(r => String(r[10] || '') === 'Lainnya')
    .reduce((sum, r) => sum + (Number(r[7]) || 0), 0);
  const tz = Session.getScriptTimeZone();
  const todayKey = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const monthKey = Utilities.formatDate(new Date(), tz, 'yyyy-MM');
  let penerimaanHariIni = 0, penerimaanBulanIni = 0;
  const receiptsToday = new Set();
  const receiptsThisMonth = new Set();
  rows.forEach((r, index) => {
    const rawDate = r[1];
    const dateKey = rawDate instanceof Date && !isNaN(rawDate)
      ? Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd')
      : String(rawDate || '').trim().slice(0, 10);
    const amount = Number(r[7]) || 0;
    const receiptKey = String(r[13] || '').trim() || ('ROW-' + index);
    if (dateKey === todayKey) { penerimaanHariIni += amount; receiptsToday.add(receiptKey); }
    if (dateKey.slice(0, 7) === monthKey) { penerimaanBulanIni += amount; receiptsThisMonth.add(receiptKey); }
  });

  return {
    totalSantri: students.filter(s => s.status.toLowerCase() === 'aktif').length,
    totalNonaktif: students.filter(s => s.status.toLowerCase() !== 'aktif').length,
    totalTransaksi: countUniqueReceipts_(rows),
    totalPenerimaan, syahriyyah, lainnya,
    penerimaanHariIni, transaksiHariIni: receiptsToday.size,
    penerimaanBulanIni, transaksiBulanIni: receiptsThisMonth.size
  };
}

function getReportData_(filters) {
  filters = filters || {};
  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  if (!log || log.getLastRow() < 2) return {rows: [], total: 0, count: 0};

  const defaultYear = getDefaultAcademicYear_();
  const data = log.getRange(2, 1, log.getLastRow() - 1, 14).getValues();
  const rows = data.map(r => {
    let jenis = String(r[10] || '').trim();
    if (!jenis) jenis = String(r[6] || '').trim() ? 'Pembayaran Syahriyyah' : 'Lainnya';
    const tanggal = formatDateForClient_(r[1]);
    const dateMonth = tanggal ? Number(tanggal.slice(5, 7)) : 0;
    const calendarMonths = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return {
      tanggal,
      id: String(r[2] || ''),
      nama: String(r[3] || ''),
      unit: String(r[4] || ''),
      kelas: String(r[5] || ''),
      bulan: String(r[6] || '') || calendarMonths[dateMonth] || '',
      nominal: Number(r[7]) || 0,
      metode: String(r[8] || ''),
      penerima: String(r[9] || ''),
      jenis,
      keterangan: String(r[11] || ''),
      tahunPelajaran: String(r[12] || defaultYear),
      nomorKwitansi: String(r[13] || '')
    };
  }).filter(r => {
    if (filters.from && r.tanggal && r.tanggal < filters.from) return false;
    if (filters.to && r.tanggal && r.tanggal > filters.to) return false;
    if (filters.jenis && r.jenis !== filters.jenis) return false;
    if (filters.unit && r.unit !== filters.unit) return false;
    if (filters.kelas && r.kelas !== filters.kelas) return false;
    if (filters.bulan && r.bulan !== filters.bulan) return false;
    if (filters.tahunPelajaran && r.tahunPelajaran !== filters.tahunPelajaran) return false;
    return true;
  }).reverse();

  return {
    rows,
    total: rows.reduce((sum, r) => sum + r.nominal, 0),
    count: countUniqueReceipts_(rows)
  };
}


/**
 * Menentukan tahun pelajaran Syahriyyah yang perlu diprioritaskan untuk seorang santri.
 * Tahun lama hanya dianggap tunggakan terdeteksi bila ada bukti transaksi Syahriyyah
 * pada tahun tersebut; tahun aktif selalu diperiksa sebagai pilihan cadangan.
 * Ini mencegah tahun sebelum santri terdaftar dianggap otomatis menunggak.
 */
function getStudentUnpaidAcademicYear_(studentId) {
  const id = String(studentId || '').trim();
  if (!id) throw new Error('ID santri wajib tersedia.');

  const student = getAllSantri_().find(s =>
    String(s.id) === id && String(s.status || '').toLowerCase() === 'aktif'
  );
  if (!student) throw new Error('Santri aktif tidak ditemukan.');

  const currentYear = getDefaultAcademicYear_();
  const currentStart = Number(currentYear.split('/')[0]);
  const monthNames = Object.keys(MONTH_COLUMNS);
  const paidByYear = {};
  const historyByYear = {};

  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  const transactions = log && log.getLastRow() >= 2
    ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
    : [];

  transactions.forEach(r => {
    if (String(r[2] || '').trim() !== id) return;

    const monthStored = String(r[6] || '').trim();
    let type = String(r[10] || '').trim();
    if (!type) type = MONTH_COLUMNS[monthStored] ? 'Pembayaran Syahriyyah' : 'Lainnya';
    if (type !== 'Pembayaran Syahriyyah') return;

    const year = String(r[12] || currentYear).trim();
    if (!/^20\d{2}\/20\d{2}$/.test(year) || Number(year.split('/')[0]) > currentStart) return;

    let month = monthStored;
    if (!MONTH_COLUMNS[month]) {
      const dateText = formatDateForClient_(r[1]);
      if (dateText) {
        const monthNumber = Number(dateText.slice(5, 7));
        month = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
          'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][monthNumber] || '';
      }
    }
    if (!MONTH_COLUMNS[month]) return;

    const amount = Number(r[7]) || 0;
    if (!paidByYear[year]) {
      paidByYear[year] = {};
      monthNames.forEach(m => paidByYear[year][m] = 0);
    }
    paidByYear[year][month] += amount;
    if (amount > 0) historyByYear[year] = true;
  });

  // Kolom Juli-Juni pada sheet utama menjadi sumber cadangan untuk tahun aktif.
  if (!paidByYear[currentYear]) {
    paidByYear[currentYear] = {};
    monthNames.forEach(m => paidByYear[currentYear][m] = 0);
  }
  const source = getSourceSheet_();
  const legacyAmounts = source.getRange(student.row, MONTH_COLUMNS.Juli, 1, 12).getValues()[0];
  monthNames.forEach((month, index) => {
    const legacyAmount = Number(String(legacyAmounts[index] || 0).replace(/[^0-9.-]/g, '')) || 0;
    const loggedAmount = Number(paidByYear[currentYear][month] || 0);
    if (legacyAmount > loggedAmount) paidByYear[currentYear][month] = legacyAmount;
    if (legacyAmount > 0) historyByYear[currentYear] = true;
  });

  const years = new Set(Object.keys(paidByYear));
  getAppConfig_().years.forEach(year => {
    if (Number(String(year).split('/')[0]) <= currentStart) years.add(year);
  });
  years.add(currentYear);

  const candidates = [...years]
    .filter(year => /^20\d{2}\/20\d{2}$/.test(year) && Number(year.split('/')[0]) <= currentStart)
    .sort((a, b) => Number(a.split('/')[0]) - Number(b.split('/')[0]))
    .map(year => {
      const paid = paidByYear[year] || {};
      const unpaidMonths = student.tarif > 0
        ? monthNames.filter(month => (Number(paid[month]) || 0) < student.tarif)
        : [];
      return {
        tahunPelajaran: year,
        bulanBelumLunas: unpaidMonths,
        adaRiwayat: !!historyByYear[year],
        jumlahBulanBelumLunas: unpaidMonths.length
      };
    })
    .filter(item =>
      item.jumlahBulanBelumLunas > 0 &&
      (item.adaRiwayat || item.tahunPelajaran === currentYear)
    );

  // Prioritas tunggakan tertua yang dapat dibuktikan; bila tidak ada, gunakan tahun aktif.
  const selected = candidates[0] || {
    tahunPelajaran: currentYear,
    bulanBelumLunas: [],
    adaRiwayat: false,
    jumlahBulanBelumLunas: 0
  };

  return {
    id: student.id,
    nama: student.nama,
    tarif: student.tarif,
    tahunPelajaran: selected.tahunPelajaran,
    bulanBelumLunas: selected.bulanBelumLunas,
    tahunBelumLunas: candidates.map(item => item.tahunPelajaran),
    jumlahTahunBelumLunas: candidates.length,
    memakaiTahunAktif: selected.tahunPelajaran === currentYear && !selected.adaRiwayat,
    keterangan: student.tarif <= 0
      ? 'Santri tercatat GRATIS; tahun pelajaran aktif digunakan.'
      : selected.tahunPelajaran === currentYear && !selected.adaRiwayat
        ? 'Belum ada riwayat pembayaran yang menunjukkan tunggakan pada tahun sebelumnya. Tahun pelajaran aktif digunakan.'
        : candidates.length > 1
          ? 'Ada tunggakan pada beberapa tahun. Sistem memprioritaskan tahun paling lama yang terdeteksi.'
          : 'Tahun dipilih berdasarkan riwayat Syahriyyah yang masih memiliki bulan belum lunas.'
  };
}



/**
 * Monitoring tagihan per santri berdasarkan tahun pelajaran, unit, kelas,
 * bulan, dan jenis pembayaran. Lunas berarti seluruh bulan yang telah jatuh
 * tempo pada filter sudah dibayar penuh. Bulan mendatang tidak dihitung sebagai
 * tunggakan. Untuk Lainnya/Semua Jenis, hanya penerimaan tercatat yang tersedia.
 */
function getPaymentStatusReport_(filters) {
  filters = filters || {};
  const year = String(filters.tahunPelajaran || getDefaultAcademicYear_()).trim();
  const jenisFilter = String(filters.jenis || '').trim();
  const monthFilter = String(filters.bulan || '').trim();
  const unitFilter = String(filters.unit || '').trim();
  const classFilter = String(filters.kelas || '').trim();

  const students = getAllSantri_().filter(s =>
    String(s.status || '').toLowerCase() === 'aktif' &&
    (!unitFilter || s.unit === unitFilter) &&
    (!classFilter || s.kelas === classFilter)
  );

  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  const transactions = log && log.getLastRow() >= 2
    ? log.getRange(2, 1, log.getLastRow() - 1, 13).getValues()
    : [];

  const monthNames = Object.keys(MONTH_COLUMNS);
  const defaultYear = getDefaultAcademicYear_();
  const paidByStudent = {};
  students.forEach(st => {
    paidByStudent[st.id] = {byMonth: {}, otherByMonth: {}, otherTotal: 0, allTotal: 0};
    monthNames.forEach(month => {
      paidByStudent[st.id].byMonth[month] = 0;
      paidByStudent[st.id].otherByMonth[month] = 0;
    });
  });

  // Kumpulkan seluruh transaksi tahun pelajaran agar rincian Juli-Juni tetap tersedia.
  transactions.forEach(r => {
    const id = String(r[2] || '').trim();
    if (!paidByStudent[id]) return;

    const monthStored = String(r[6] || '').trim();
    let type = String(r[10] || '').trim();
    if (!type) type = MONTH_COLUMNS[monthStored] ? 'Pembayaran Syahriyyah' : 'Lainnya';

    const rowYear = String(r[12] || defaultYear).trim();
    if (rowYear !== year) return;

    let month = monthStored;
    if (!MONTH_COLUMNS[month]) {
      const dateText = formatDateForClient_(r[1]);
      if (dateText) {
        const monthNumber = Number(dateText.slice(5, 7));
        month = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
          'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][monthNumber] || '';
      }
    }
    if (!MONTH_COLUMNS[month]) return;

    const amount = Number(r[7]) || 0;
    const item = paidByStudent[id];
    item.allTotal += amount;

    if (type === 'Pembayaran Syahriyyah') {
      item.byMonth[month] += amount;
    } else if (type === 'Lainnya') {
      item.otherByMonth[month] += amount;
      item.otherTotal += amount;
    }
  });

  // Untuk tahun database utama, nilai pada kolom Juli-Juni tetap menjadi sumber cadangan.
  if (year === defaultYear && (!jenisFilter || jenisFilter === 'Pembayaran Syahriyyah')) {
    const source = getSourceSheet_();
    students.forEach(st => {
      const item = paidByStudent[st.id];
      monthNames.forEach(month => {
        const loggedAmount = Number(item.byMonth[month] || 0);
        const cellValue = source.getRange(st.row, MONTH_COLUMNS[month]).getValue();
        const sourceAmount = Number(String(cellValue || 0).replace(/[^0-9.-]/g, '')) || 0;
        if (sourceAmount > loggedAmount) {
          item.byMonth[month] = sourceAmount;
          item.allTotal += sourceAmount - loggedAmount;
        }
      });
    });
  }

  // Tagihan Syahriyyah hanya dihitung untuk bulan yang sudah jatuh tempo.
  // Tahun ajaran lampau memiliki 12 bulan jatuh tempo; tahun berjalan dihitung sampai bulan ini.
  const todayParts = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM').split('-').map(Number);
  const calendarYear = todayParts[0];
  const calendarMonth = todayParts[1];
  const currentAcademicStart = calendarMonth >= 7 ? calendarYear : calendarYear - 1;
  const selectedAcademicStart = Number(year.split('/')[0]);
  let dueMonthCount = 0;
  if (selectedAcademicStart < currentAcademicStart) dueMonthCount = 12;
  else if (selectedAcademicStart === currentAcademicStart) {
    dueMonthCount = calendarMonth >= 7 ? calendarMonth - 6 : calendarMonth + 6;
  }
  const monthNameByNumber = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const currentCalendarMonth = monthNameByNumber[calendarMonth] || '';
  const assessmentMonth = MONTH_COLUMNS[monthFilter] ? monthFilter : currentCalendarMonth;
  const dueMonths = monthNames.slice(0, dueMonthCount);
  const isSyahriyyahView = jenisFilter === 'Pembayaran Syahriyyah';
  const hasBillData = isSyahriyyahView;

  const rows = students.map(st => {
    const item = paidByStudent[st.id];
    const tariff = Math.max(0, Number(st.tarif) || 0);
    const rincianBulan = monthNames.map((month, index) => {
      const syahriyyahAmount = Number(item.byMonth[month] || 0);
      const otherAmount = Number(item.otherByMonth[month] || 0);
      const amount = jenisFilter === 'Pembayaran Syahriyyah'
        ? syahriyyahAmount
        : jenisFilter === 'Lainnya'
          ? otherAmount
          : syahriyyahAmount + otherAmount;

      let monthStatus;
      if (jenisFilter === 'Pembayaran Syahriyyah') {
        if (tariff <= 0) monthStatus = 'GRATIS';
        else if (index >= dueMonthCount) {
          if (syahriyyahAmount >= tariff && tariff > 0) monthStatus = 'Dibayar di Muka';
          else if (syahriyyahAmount > 0) monthStatus = 'Pembayaran di Muka (Parsial)';
          else monthStatus = 'Belum Jatuh Tempo';
        } else if (syahriyyahAmount >= tariff) monthStatus = 'Lunas';
        else if (syahriyyahAmount > 0) monthStatus = 'Belum Lunas';
        else monthStatus = 'Belum Bayar';
      } else {
        monthStatus = amount > 0 ? 'Ada Pembayaran' : 'Belum Ada Pembayaran';
      }

      return {
        bulan: month,
        nominalSyahriyyah: syahriyyahAmount,
        nominalLainnya: otherAmount,
        nominal: amount,
        status: monthStatus
      };
    });

    // Ringkasan status/tagihan hanya menilai satu bulan: bulan yang dipilih,
    // atau bulan kalender saat ini jika filter bulan dibiarkan otomatis.
    const monthsToAssess = MONTH_COLUMNS[assessmentMonth] && dueMonths.includes(assessmentMonth)
      ? [assessmentMonth]
      : [];
    const syahriyyahPaid = monthsToAssess.reduce((sum, month) =>
      sum + Number(item.byMonth[month] || 0), 0);
    const futureMonthsSelected = MONTH_COLUMNS[assessmentMonth] && !dueMonths.includes(assessmentMonth)
      ? [assessmentMonth]
      : [];
    const paidInAdvance = isSyahriyyahView
      ? futureMonthsSelected.reduce((sum, month) => sum + Number(item.byMonth[month] || 0), 0)
      : 0;
    const otherMonths = MONTH_COLUMNS[assessmentMonth] ? [assessmentMonth] : [];
    const otherPaid = otherMonths.reduce((sum, month) =>
      sum + Number(item.otherByMonth[month] || 0), 0);

    let status;
    let paidAmount;
    let totalTagihan = null;
    let sisaTagihan = null;
    let bulanDitagihkan = 0;
    let bulanLunas = 0;

    if (isSyahriyyahView) {
      bulanDitagihkan = monthsToAssess.length;
      totalTagihan = tariff * bulanDitagihkan;
      paidAmount = syahriyyahPaid;
      sisaTagihan = Math.max(0, totalTagihan - paidAmount);

      if (tariff <= 0) {
        status = 'GRATIS';
        totalTagihan = 0;
        sisaTagihan = 0;
      } else if (!bulanDitagihkan) {
        const allFutureMonthsPaid = futureMonthsSelected.length > 0 && tariff > 0 &&
          futureMonthsSelected.every(month => Number(item.byMonth[month] || 0) >= tariff);
        if (allFutureMonthsPaid) status = 'Dibayar di Muka';
        else if (paidInAdvance > 0) status = 'Pembayaran di Muka (Parsial)';
        else status = 'Belum Jatuh Tempo';
      } else {
        bulanLunas = monthsToAssess.filter(month =>
          Number(item.byMonth[month] || 0) >= tariff
        ).length;
        if (bulanLunas === bulanDitagihkan) status = 'Lunas';
        else if (paidAmount > 0) status = 'Belum Lunas';
        else status = 'Belum Bayar';
      }
    } else if (jenisFilter === 'Lainnya') {
      paidAmount = otherPaid;
      status = paidAmount > 0 ? 'Ada Pembayaran' : 'Belum Ada Pembayaran';
    } else {
      const allPaid = (Number(item.byMonth[assessmentMonth]) || 0) + otherPaid;
      paidAmount = allPaid;
      status = paidAmount > 0 ? 'Ada Pembayaran' : 'Belum Ada Pembayaran';
    }

    return {
      id: st.id, nama: st.nama, unit: st.unit, kelas: st.kelas,
      tarif: isSyahriyyahView ? tariff : null,
      totalTagihan,
      dibayar: paidAmount,
      dibayarDimuka: paidInAdvance,
      sisaTagihan,
      bulanDitagihkan,
      bulanLunas,
      bulanPenilaian: assessmentMonth,
      status,
      rincianBulan
    };
  });

  const countByStatus = status => rows.filter(row => row.status === status).length;
  const totalTagihan = hasBillData
    ? rows.reduce((sum, row) => sum + (Number(row.totalTagihan) || 0), 0)
    : null;
  const totalSisaTagihan = hasBillData
    ? rows.reduce((sum, row) => sum + (Number(row.sisaTagihan) || 0), 0)
    : null;

  return {
    rows,
    totalSantri: rows.length,
    lunas: countByStatus('Lunas'),
    belumLunas: countByStatus('Belum Lunas'),
    belumBayar: countByStatus('Belum Bayar'),
    gratis: countByStatus('GRATIS'),
    belumJatuhTempo: countByStatus('Belum Jatuh Tempo'),
    adaPembayaran: countByStatus('Ada Pembayaran'),
    totalTagihan,
    totalDibayar: rows.reduce((sum, row) => sum + (Number(row.dibayar) || 0), 0),
    totalDibayarDimuka: rows.reduce((sum, row) => sum + (Number(row.dibayarDimuka) || 0), 0),
    totalSisaTagihan,
    hasBillData,
    dueMonthCount,
    mode: jenisFilter || 'Semua jenis',
    keterangan: isSyahriyyahView
      ? (dueMonths.includes(assessmentMonth)
        ? `Status, tagihan, pembayaran, dan sisa dihitung hanya untuk bulan ${assessmentMonth} pada tahun pelajaran ${year}. Rincian Juli-Juni tetap ditampilkan terpisah.`
        : `Bulan ${assessmentMonth} belum jatuh tempo pada tahun pelajaran ${year}. Pembayaran yang masuk untuk bulan ini dicatat sebagai pembayaran di muka; rincian Juli-Juni tetap ditampilkan.`)
      : `Status dan nominal penerimaan dihitung hanya untuk bulan ${assessmentMonth} pada tahun pelajaran ${year}. Tarif dan sisa tagihan tidak dihitung karena jenis biaya bebas belum memiliki tarif baku per santri.`
  };
}
function formatDateForClient_(value) {
  if (value instanceof Date && !isNaN(value)) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d) ? '' : Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/**
 * Menyiapkan kolom tambahan tanpa menghapus atau mengubah data transaksi lama.
 * Kolom M dipakai untuk Tahun Pelajaran.
 */


function dateForInput_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function getEditablePayments_() {
  const log = ensureTransactionSheet_(getSpreadsheet_());
  const last = log.getLastRow();
  if (last < 2) return [];
  const values = log.getRange(2, 1, last - 1, 14).getValues();
  return values.map((r, i) => ({
    row: i + 2,
    waktuInput: r[0] instanceof Date
      ? Utilities.formatDate(r[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
      : String(r[0] || ''),
    tanggal: dateForInput_(r[1]),
    tanggalTampil: r[1] instanceof Date
      ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'dd/MM/yyyy')
      : String(r[1] || ''),
    idSantri: String(r[2] || ''),
    namaSantri: String(r[3] || ''),
    unit: String(r[4] || ''),
    kelas: String(r[5] || ''),
    bulan: String(r[6] || ''),
    nominal: Number(r[7]) || 0,
    metode: String(r[8] || ''),
    penerima: String(r[9] || ''),
    jenisPembayaran: String(r[10] || (MONTH_COLUMNS[String(r[6] || '').trim()] ? 'Pembayaran Syahriyyah' : 'Lainnya')),
    keterangan: String(r[11] || ''),
    tahunPelajaran: String(r[12] || ''),
    nomorKwitansi: String(r[13] || '')
  })).reverse();
}

function updatePayment_(data) {
  if (!data || !Number.isInteger(Number(data.row)) || Number(data.row) < 2) {
    throw new Error('Transaksi yang akan diedit tidak valid.');
  }
  const jenis = String(data.jenisPembayaran || '').trim();
  const isSyahriyyah = jenis === 'Pembayaran Syahriyyah';
  const isLainnya = jenis === 'Lainnya';
  if (!isSyahriyyah && !isLainnya) throw new Error('Jenis pembayaran tidak valid.');
  ['tanggal', 'identitas', 'nominal', 'metode', 'penerima'].forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi semua kolom wajib.');
  });
  const bulan = String(data.bulan || '').trim();
  const keterangan = String(data.keterangan || '').trim();
  if (isSyahriyyah && !MONTH_COLUMNS[bulan]) throw new Error('Bulan pembayaran tidak valid.');
  if (isLainnya && !keterangan) throw new Error('Keterangan pembayaran wajib diisi.');
  const nominal = Number(data.nominal);
  if (!Number.isFinite(nominal) || nominal <= 0) throw new Error('Nominal harus lebih dari 0.');

  const ss = getSpreadsheet_();
  const log = ensureTransactionSheet_(getSpreadsheet_());
  const row = Number(data.row);
  if (row > log.getLastRow()) throw new Error('Transaksi tidak ditemukan.');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const old = log.getRange(row, 1, 1, 13).getValues()[0];
    const oldId = String(old[2] || '').trim();
    const oldName = String(old[3] || '').trim();
    const oldType = String(old[10] || 'Pembayaran Syahriyyah').trim();
    const oldMonth = String(old[6] || '').trim();
    const oldAmount = Number(old[7]) || 0;
    const oldYear = String(old[12] || getDefaultAcademicYear_()).trim();
    const newYear = String(data.tahunPelajaran || getDefaultAcademicYear_()).trim();
    const defaultYear = getDefaultAcademicYear_();

    const santriList = getSantriList_();
    const key = String(data.identitas).trim().toLowerCase();
    const santri = santriList.find(s => s.id.toLowerCase() === key || s.nama.toLowerCase() === key);
    if (!santri) throw new Error('Santri tidak ditemukan. Gunakan ID atau nama santri yang terdaftar.');

    const source = ss.getSheetByName(SOURCE_SHEET);
    if (!source) throw new Error('Sheet sumber tidak ditemukan.');

    // Kembalikan nilai transaksi lama dari rekap bulan lama, lalu terapkan transaksi baru.
    if (oldType === 'Pembayaran Syahriyyah' && oldYear === defaultYear && MONTH_COLUMNS[oldMonth]) {
      const oldStudent = santriList.find(s => s.id === oldId) ||
        santriList.find(s => s.nama.toLowerCase() === oldName.toLowerCase());
      if (oldStudent) {
        const cell = source.getRange(oldStudent.row, MONTH_COLUMNS[oldMonth]);
        const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
        cell.setValue(Math.max(0, current - oldAmount));
      }
    }
    if (isSyahriyyah && newYear === defaultYear) {
      const cell = source.getRange(santri.row, MONTH_COLUMNS[bulan]);
      const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
      cell.setValue(current + nominal);
    }

    // Catat jejak perubahan sebelum mengganti data transaksi.
    let audit = ss.getSheetByName('Audit Edit Pembayaran');
    if (!audit) {
      audit = ss.insertSheet('Audit Edit Pembayaran');
      audit.appendRow(['Waktu Edit','Baris Transaksi','ID Lama','Nama Lama','Jenis Lama','Bulan Lama','Nominal Lama','ID Baru','Nama Baru','Jenis Baru','Bulan Baru','Nominal Baru','Editor']);
      audit.setFrozenRows(1);
    }
    audit.appendRow([
      new Date(), row, oldId, oldName, oldType, oldMonth, oldAmount,
      santri.id, santri.nama, jenis, isSyahriyyah ? bulan : '', nominal,
      Session.getActiveUser().getEmail() || 'Pengguna aplikasi'
    ]);

    log.getRange(row, 1, 1, 13).setValues([[
      old[0] || new Date(), data.tanggal, santri.id, santri.nama,
      santri.unit, santri.kelas, isSyahriyyah ? bulan : '', nominal,
      data.metode, String(data.penerima).trim(), jenis,
      isLainnya ? keterangan : '', String(data.tahunPelajaran || '').trim()
    ]]);
    log.getRange(row, 8).setNumberFormat('"Rp" #,##0');

    return {ok:true, message:'Perubahan pembayaran berhasil disimpan. Rekap Syahriyyah dan catatan audit telah diperbarui.'};
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menghapus satu rincian transaksi dari Riwayat Pembayaran.
 * Jika satu nomor kwitansi berisi beberapa rincian, rincian lain tetap tersimpan.
 * Rekap Syahriyyah dan Rekap Pembayaran Lainnya diselaraskan dengan penghapusan.
 */
function deletePayment_(data) {
  const row = Number(data && data.row);
  const expected = data && data.expected;
  if (!Number.isInteger(row) || row < 2) throw new Error('Transaksi yang akan dihapus tidak valid.');
  if (!expected || typeof expected !== 'object') throw new Error('Data verifikasi transaksi tidak tersedia.');

  const ss = getSpreadsheet_();
  const log = ensureTransactionSheet_(ss);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  let sourceCell = null;
  let sourceBefore;
  let rowDeleted = false;
  let oldRecord = null;
  let recapNeedsSync = false;

  try {
    if (row > log.getLastRow()) throw new Error('Transaksi tidak ditemukan. Muat ulang daftar transaksi.');

    const old = log.getRange(row, 1, 1, 14).getValues()[0];
    oldRecord = old.slice();
    const oldId = String(old[2] || '').trim();
    const oldName = String(old[3] || '').trim();
    const oldUnit = String(old[4] || '').trim();
    const oldMonth = String(old[6] || '').trim();
    const oldAmount = Number(old[7]) || 0;
    const oldType = String(old[10] || (MONTH_COLUMNS[oldMonth] ? 'Pembayaran Syahriyyah' : 'Lainnya')).trim();
    const oldDescription = String(old[11] || '').trim();
    const storedYear = String(old[12] || '').trim();
    const oldYear = storedYear || getDefaultAcademicYear_();
    const oldReceipt = String(old[13] || '').trim();
    const oldDate = dateForInput_(old[1]);
    const oldInputTime = old[0] instanceof Date
      ? Utilities.formatDate(old[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
      : String(old[0] || '');

    // Verifikasi snapshot agar daftar lama tidak dapat menghapus baris lain setelah
    // ada transaksi yang disisipkan/dihapus oleh pengguna lain.
    const checks = [
      ['waktuInput', oldInputTime], ['tanggal', oldDate], ['idSantri', oldId],
      ['nominal', oldAmount], ['jenisPembayaran', oldType], ['bulan', oldMonth],
      ['keterangan', oldDescription], ['tahunPelajaran', storedYear],
      ['nomorKwitansi', oldReceipt]
    ];
    checks.forEach(([key, actual]) => {
      if (Object.prototype.hasOwnProperty.call(expected, key) &&
          String(expected[key] == null ? '' : expected[key]) !== String(actual == null ? '' : actual)) {
        throw new Error('Daftar transaksi sudah berubah. Muat ulang daftar, lalu coba hapus kembali.');
      }
    });

    const defaultYear = getDefaultAcademicYear_();
    if (oldType === 'Pembayaran Syahriyyah' && oldYear === defaultYear && MONTH_COLUMNS[oldMonth]) {
      const students = getAllSantri_();
      const oldStudent = students.find(s => String(s.id) === oldId) ||
        students.find(s => String(s.nama || '').toLowerCase() === oldName.toLowerCase());
      if (!oldStudent) throw new Error('Data santri asal tidak ditemukan. Penghapusan dibatalkan agar rekap tidak berubah keliru.');
      const source = getSourceSheet_();
      sourceCell = source.getRange(oldStudent.row, MONTH_COLUMNS[oldMonth]);
      sourceBefore = sourceCell.getValue();
      const current = Number(String(sourceBefore || 0).replace(/[^0-9.-]/g, '')) || 0;
      sourceCell.setValue(Math.max(0, current - oldAmount));
    }

    if (oldType === 'Lainnya') recapNeedsSync = !!ss.getSheetByName(OTHER_PAYMENT_SHEET);

    // Hapus hanya satu baris/rincian yang dipilih.
    log.deleteRow(row);
    rowDeleted = true;

    if (recapNeedsSync) {
      const recap = ss.getSheetByName(OTHER_PAYMENT_SHEET);
      const lastLogRow = log.getLastRow();
      const remainingOtherRows = lastLogRow >= 2
        ? log.getRange(2, 1, lastLogRow - 1, 14).getValues()
            .filter(r => String(r[10] || (String(r[6] || '').trim() ? 'Pembayaran Syahriyyah' : 'Lainnya')).trim() === 'Lainnya')
            .map(r => [r[1], r[2], r[3], r[4], r[5], r[11], Number(r[7]) || 0, r[8], r[9], r[13] || ''])
        : [];
      if (recap.getLastRow() >= 5) recap.getRange(5, 1, recap.getLastRow() - 4, 10).clearContent();
      if (remainingOtherRows.length) recap.getRange(5, 1, remainingOtherRows.length, 10).setValues(remainingOtherRows);
      formatOtherPaymentSheet_(recap);
    }

    // Audit menyimpan detail transaksi yang dihapus untuk keperluan pemeriksaan.
    let audit = ss.getSheetByName('Audit Hapus Pembayaran');
    if (!audit) {
      audit = ss.insertSheet('Audit Hapus Pembayaran');
      audit.appendRow([
        'Waktu Hapus','Baris Asal','Waktu Input','Tanggal Pembayaran','ID Santri',
        'Nama Santri','Unit Pendidikan','Kelas','Bulan','Nominal','Metode',
        'Penerima','Jenis Pembayaran','Keterangan','Tahun Pelajaran','Nomor Kwitansi','Penghapus'
      ]);
      audit.setFrozenRows(1);
    }
    audit.appendRow([
      new Date(), row, old[0], old[1], oldId, oldName, oldUnit, old[5],
      oldMonth, oldAmount, old[8], old[9], oldType, oldDescription,
      storedYear, oldReceipt, Session.getActiveUser().getEmail() || 'Pengguna aplikasi'
    ]);

    return {
      ok: true,
      message: oldReceipt
        ? 'Satu rincian pembayaran berhasil dihapus dari kwitansi ' + oldReceipt + '. Rincian lain pada kwitansi yang sama tetap tersimpan.'
        : 'Satu rincian pembayaran berhasil dihapus.',
      nomorKwitansi: oldReceipt
    };
  } catch (error) {
    if (rowDeleted && oldRecord) {
      try {
        log.insertRowBefore(row);
        log.getRange(row, 1, 1, 14).setValues([oldRecord]);
      } catch (restoreLogError) {}
    }
    if (sourceCell) {
      try { sourceCell.setValue(sourceBefore); } catch (restoreSourceError) {}
    }
    if (rowDeleted && recapNeedsSync) {
      try {
        const recap = ss.getSheetByName(OTHER_PAYMENT_SHEET);
        const lastLogRow = log.getLastRow();
        const remainingOtherRows = lastLogRow >= 2
          ? log.getRange(2, 1, lastLogRow - 1, 14).getValues()
              .filter(r => String(r[10] || (String(r[6] || '').trim() ? 'Pembayaran Syahriyyah' : 'Lainnya')).trim() === 'Lainnya')
              .map(r => [r[1], r[2], r[3], r[4], r[5], r[11], Number(r[7]) || 0, r[8], r[9], r[13] || ''])
          : [];
        if (recap && recap.getLastRow() >= 5) recap.getRange(5, 1, recap.getLastRow() - 4, 10).clearContent();
        if (recap && remainingOtherRows.length) recap.getRange(5, 1, remainingOtherRows.length, 10).setValues(remainingOtherRows);
        if (recap) formatOtherPaymentSheet_(recap);
      } catch (restoreRecapError) {}
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}
