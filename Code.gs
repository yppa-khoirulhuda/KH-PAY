const SPREADSHEET_ID = '1Wn-D_CgKAt7Hwxcuw6zMQfL8lI5nWtm_onh5TY5km9I';
const SOURCE_SHEET = 'Pembayaran Infak';
const FIRST_DATA_ROW = 6;
const TRANSACTION_SHEET = 'Riwayat Pembayaran';
const OTHER_PAYMENT_SHEET = 'Rekap Pembayaran Lainnya';
const PAYMENT_MASTER_SHEET = 'Master Jenis Pembayaran';
const STUDENT_RATE_SHEET = 'Tarif Khusus Pembayaran';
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
  getPaymentStatusReport: getPaymentStatusReport_, getStudentUnpaidAcademicYear: getStudentUnpaidAcademicYear_,
  getPaymentManagementData: getPaymentManagementData_, getStudentPaymentOptions: getStudentPaymentOptions_,
  savePaymentType: savePaymentType_, setPaymentTypeStatus: setPaymentTypeStatus_,
  saveStudentPaymentRate: saveStudentPaymentRate_, deleteStudentPaymentRate: deleteStudentPaymentRate_,
  getEditablePayments: getEditablePayments_,
  updatePayment: updatePayment_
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
    lainnya:rows.filter(r=>String(r[10]||'')!=='Pembayaran Syahriyyah').reduce((sum,r)=>sum+(Number(r[7])||0),0)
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

  const paymentManagementActions=['getPaymentManagementData','savePaymentType','setPaymentTypeStatus','saveStudentPaymentRate','deleteStudentPaymentRate'];
  if(paymentManagementActions.includes(action) && !['Admin Utama','Admin Yayasan'].includes(user.role)) {
    throw new Error('Hanya Admin Yayasan atau Admin Utama yang dapat mengelola jenis dan tarif pembayaran.');
  }

  const adminRoles=['Admin Utama','Admin Yayasan'];
  const financeRoles=['Admin Utama','Admin Yayasan','Bendahara'];
  const unitReadRoles=['Kepala Unit','Operator Unit'];
  const unitWriteRoles=['Operator Unit'];
  const financeActions=['getAppConfig','getSantriList','getStudentDirectory','getDashboardData','getReportData','getPaymentStatusReport','getStudentUnpaidAcademicYear','getStudentPaymentOptions','getEditablePayments','savePayment','updatePayment'];
  const unitActions=['getAppConfig','getSantriList','getStudentDirectory','getDashboardData','getReportData','getPaymentStatusReport','getStudentUnpaidAcademicYear','getStudentPaymentOptions','getEditablePayments','addSantri','updateSantri','setSantriStatus','savePayment','updatePayment'];
  if(adminRoles.includes(user.role)) {
    // Admin Yayasan dapat mengelola operasional, tetapi pengelolaan akun hanya Admin Utama.
  } else if(user.role==='Bendahara') {
    if(!financeActions.includes(action)) throw new Error('Peran Bendahara tidak memiliki izin untuk menu ini.');
  } else if(unitReadRoles.includes(user.role)) {
    if(!unitActions.includes(action)) throw new Error('Peran '+user.role+' tidak memiliki izin untuk menu ini.');
    if(user.role==='Kepala Unit' && ['addSantri','updateSantri','setSantriStatus','savePayment','updatePayment'].includes(action)) {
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
    if(action==='getStudentPaymentOptions') unitCheck_(user,args[0]);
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
  }
  const fn=API_ACTIONS[action]; if(!fn) throw new Error('Aksi tidak diizinkan.');
  return fn.apply(null,args);
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Sistem Administrasi Santri - Yayasan Pondok Pesantren Al-Qur’an Khoirul Huda')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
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

function readPaymentMasterRowsIfExists_() {
  const sheet = getSpreadsheet_().getSheetByName(PAYMENT_MASTER_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues()
    .filter(r => String(r[0] || '').trim() && String(r[1] || '').trim())
    .map(r => ({
      id: String(r[0]).trim(), nama: String(r[1]).trim(),
      skema: String(r[2] || 'Sekali Bayar').trim(),
      tahunPelajaran: String(r[3] || '').trim(),
      tarifUmum: Number(r[4]) || 0,
      status: String(r[5] || 'Aktif').trim(),
      keterangan: String(r[6] || '').trim()
    }));
}

function getAppConfig_() {
  const current = getDefaultAcademicYear_();
  const start = Number(current.split('/')[0]);
  const years = [];
  for (let y = start - 2; y <= start + 5; y++) years.push(y + '/' + (y + 1));
  // Login dan konfigurasi umum hanya membaca sheet bila sudah ada; tidak membuat sheet.
  // Gabungkan nama kategori lintas tahun agar filter laporan dan riwayat tetap tersedia,
  // termasuk kategori yang sekarang sudah Nonaktif.
  const masterRows = readPaymentMasterRowsIfExists_();
  const names = [...new Set(masterRows.map(t => t.nama))];
  const paymentTypes = names.map(name => {
    const rows = masterRows.filter(t => t.nama === name);
    const preferred = rows.find(t => t.tahunPelajaran === current) || rows[0];
    return Object.assign({}, preferred, {
      status: rows.some(t => t.status === 'Aktif') ? 'Aktif' : 'Nonaktif'
    });
  }).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  return {defaultYear: current, years, units: UNITS, paymentTypes};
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


function ensurePaymentManagementSheets_() {
  const ss = getSpreadsheet_();
  let master = ss.getSheetByName(PAYMENT_MASTER_SHEET);
  if (!master) {
    master = ss.insertSheet(PAYMENT_MASTER_SHEET);
    master.getRange(1, 1, 1, 9).setValues([[
      'ID Pembayaran', 'Nama Pembayaran', 'Skema Tagihan', 'Tahun Pelajaran',
      'Tarif Umum (Rp)', 'Status', 'Keterangan', 'Dibuat', 'Diubah'
    ]]);
    master.setFrozenRows(1);
  }
  let rates = ss.getSheetByName(STUDENT_RATE_SHEET);
  if (!rates) {
    rates = ss.insertSheet(STUDENT_RATE_SHEET);
    rates.getRange(1, 1, 1, 10).setValues([[
      'ID Tarif', 'ID Santri', 'Nama Santri', 'ID Pembayaran', 'Nama Pembayaran',
      'Tahun Pelajaran', 'Tarif Khusus (Rp)', 'Status Tarif', 'Catatan', 'Diubah'
    ]]);
    rates.setFrozenRows(1);
  }

  const currentYear = getDefaultAcademicYear_();
  const currentStart = Number(currentYear.split('/')[0]);
  const existing = master.getLastRow() >= 2
    ? master.getRange(2, 1, master.getLastRow() - 1, 9).getValues()
    : [];
  // Siapkan master Syahriyyah untuk tahun berjalan dan dua tahun sebelumnya,
  // agar pelunasan tunggakan lama tetap punya master tarif/tahun tersendiri.
  for (let y = currentStart - 2; y <= currentStart; y++) {
    const year = y + '/' + (y + 1);
    const exists = existing.some(r =>
      String(r[1] || '').trim() === 'Pembayaran Syahriyyah' &&
      String(r[3] || '').trim() === year
    );
    if (!exists) {
      const row = [
        'PAY-SYAHRIYYAH-' + year.replace('/', '-'),
        'Pembayaran Syahriyyah', 'Bulanan', year, 0, 'Aktif',
        'Tarif mengikuti tarif Syahriyyah pada data santri, kecuali ada penyesuaian khusus.',
        new Date(), new Date()
      ];
      master.appendRow(row);
      existing.push(row);
    }
  }
  return {master, rates};
}

function readPaymentMasterRows_() {
  const sheets = ensurePaymentManagementSheets_();
  if (sheets.master.getLastRow() < 2) return [];
  return sheets.master.getRange(2, 1, sheets.master.getLastRow() - 1, 9).getValues()
    .filter(r => String(r[0] || '').trim() && String(r[1] || '').trim())
    .map(r => ({
      id: String(r[0]).trim(), nama: String(r[1]).trim(),
      skema: String(r[2] || 'Sekali Bayar').trim(),
      tahunPelajaran: String(r[3] || '').trim(),
      tarifUmum: Number(r[4]) || 0,
      status: String(r[5] || 'Aktif').trim(),
      keterangan: String(r[6] || '').trim()
    }));
}

function readStudentPaymentRatesFromSheet_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues()
    .filter(r => String(r[0] || '').trim())
    .map(r => ({
      id: String(r[0]).trim(), idSantri: String(r[1]).trim(),
      namaSantri: String(r[2]).trim(), idPembayaran: String(r[3]).trim(),
      namaPembayaran: String(r[4]).trim(), tahunPelajaran: String(r[5]).trim(),
      tarif: Number(r[6]) || 0, statusTarif: String(r[7] || 'Khusus').trim(),
      keterangan: String(r[8] || '').trim()
    }));
}

function readStudentPaymentRates_() {
  const sheets = ensurePaymentManagementSheets_();
  return readStudentPaymentRatesFromSheet_(sheets.rates);
}

function readStudentPaymentRatesIfExists_() {
  const sheet = getSpreadsheet_().getSheetByName(STUDENT_RATE_SHEET);
  return readStudentPaymentRatesFromSheet_(sheet);
}

function getPaymentManagementData_() {
  const types = readPaymentMasterRows_();
  const rates = readStudentPaymentRates_();
  const students = getAllSantri_().filter(s => s.status.toLowerCase() === 'aktif')
    .map(s => ({id: s.id, nama: s.nama, unit: s.unit, kelas: s.kelas}));
  return {types, rates, students, years: getAppConfig_().years, defaultYear: getDefaultAcademicYear_()};
}

function savePaymentType_(data) {
  data = data || {};
  const name = String(data.nama || '').trim();
  const scheme = String(data.skema || '').trim();
  const year = String(data.tahunPelajaran || '').trim();
  const tariff = Number(data.tarifUmum || 0);
  if (!name) throw new Error('Nama pembayaran wajib diisi.');
  if (name.length > 100) throw new Error('Nama pembayaran maksimal 100 karakter.');
  if (!['Bulanan', 'Sekali Bayar'].includes(scheme)) throw new Error('Pilih skema tagihan yang valid.');
  if (!/^20\d{2}\/20\d{2}$/.test(year)) throw new Error('Tahun pelajaran tidak valid.');
  if (!Number.isFinite(tariff) || tariff < 0) throw new Error('Tarif umum harus nol atau lebih.');
  if (name.toLowerCase() === 'lainnya') throw new Error('Nama "Lainnya" dicadangkan untuk pencatatan rincian bebas.');
  if (name === 'Pembayaran Syahriyyah' && scheme !== 'Bulanan') throw new Error('Pembayaran Syahriyyah harus menggunakan skema Bulanan.');
  const requestedStatus = String(data.status || 'Aktif').trim();
  if (!['Aktif', 'Nonaktif'].includes(requestedStatus)) throw new Error('Status jenis pembayaran tidak valid.');
  if (name === 'Pembayaran Syahriyyah' && requestedStatus !== 'Aktif') {
    throw new Error('Pembayaran Syahriyyah merupakan kategori inti dan tidak dapat dinonaktifkan.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const {master} = ensurePaymentManagementSheets_();
    const values = master.getLastRow() >= 2
      ? master.getRange(2, 1, master.getLastRow() - 1, 9).getValues()
      : [];
    const id = String(data.id || '').trim();
    const editingIndex = id ? values.findIndex(r => String(r[0]) === id) : -1;
    if (id && editingIndex < 0) throw new Error('Jenis pembayaran tidak ditemukan.');
    const duplicate = values.some((r, i) =>
      i !== editingIndex &&
      String(r[1] || '').trim().toLowerCase() === name.toLowerCase() &&
      String(r[3] || '').trim() === year
    );
    if (duplicate) throw new Error('Nama pembayaran tersebut sudah ada pada tahun pelajaran yang sama.');

    const now = new Date();
    if (editingIndex >= 0) {
      const oldRow = values[editingIndex];
      const oldName = String(oldRow[1] || '').trim();
      const oldScheme = String(oldRow[2] || '').trim();
      const oldYear = String(oldRow[3] || '').trim();
      const transactions = getSpreadsheet_().getSheetByName(TRANSACTION_SHEET);
      const hasHistory = transactions && transactions.getLastRow() >= 2
        ? transactions.getRange(2, 1, transactions.getLastRow() - 1, 13).getValues().some(r => {
            let rowType = String(r[10] || '').trim();
            const rowMonth = String(r[6] || '').trim();
            if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
            return rowType === oldName && String(r[12] || '').trim() === oldYear;
          })
        : false;
      if (hasHistory && (name !== oldName || scheme !== oldScheme || year !== oldYear)) {
        throw new Error('Nama, skema, atau tahun jenis pembayaran tidak dapat diubah karena sudah memiliki transaksi. Nonaktifkan jenis lama dan buat jenis baru agar riwayat tetap akurat.');
      }
      if (hasHistory && tariff !== (Number(oldRow[4]) || 0)) {
        throw new Error('Tarif umum tidak dapat diubah karena jenis pembayaran ini sudah memiliki transaksi. Gunakan tarif khusus sebelum ada transaksi atau tetapkan tarif pada tahun pelajaran baru.');
      }
      const rowNumber = editingIndex + 2;
      const created = oldRow[7] || now;
      master.getRange(rowNumber, 1, 1, 9).setValues([[
        id, name, scheme, year, tariff, requestedStatus,
        String(data.keterangan || '').trim(), created, now
      ]]);
      return {ok: true, message: 'Jenis pembayaran berhasil diperbarui.'};
    }

    const newId = 'PAY-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
    master.appendRow([
      newId, name, scheme, year, tariff, requestedStatus,
      String(data.keterangan || '').trim(), now, now
    ]);
    return {ok: true, message: 'Jenis pembayaran berhasil ditambahkan dan tarif umum berlaku untuk semua santri aktif.' , id: newId};
  } finally {
    lock.releaseLock();
  }
}

function setPaymentTypeStatus_(id, status) {
  id = String(id || '').trim();
  if (!['Aktif', 'Nonaktif'].includes(status)) throw new Error('Status jenis pembayaran tidak valid.');
  const {master} = ensurePaymentManagementSheets_();
  if (master.getLastRow() < 2) throw new Error('Jenis pembayaran tidak ditemukan.');
  const values = master.getRange(2, 1, master.getLastRow() - 1, 9).getValues();
  const index = values.findIndex(r => String(r[0]) === id);
  if (index < 0) throw new Error('Jenis pembayaran tidak ditemukan.');
  if (String(values[index][1] || '').trim() === 'Pembayaran Syahriyyah' && status !== 'Aktif') {
    throw new Error('Pembayaran Syahriyyah merupakan kategori inti dan tidak dapat dinonaktifkan.');
  }
  master.getRange(index + 2, 6).setValue(status);
  master.getRange(index + 2, 9).setValue(new Date());
  return {ok: true, message: 'Jenis pembayaran diubah menjadi ' + status + '.'};
}

function saveStudentPaymentRate_(data) {
  data = data || {};
  const paymentId = String(data.idPembayaran || '').trim();
  const year = String(data.tahunPelajaran || '').trim();
  const studentIds = [...new Set(
    (Array.isArray(data.idSantriList) ? data.idSantriList : [data.idSantri])
      .map(value => String(value || '').trim()).filter(Boolean)
  )];
  const free = data.gratis === true || String(data.gratis).toLowerCase() === 'true';
  const tariff = free ? 0 : Number(data.tarif);
  if (!studentIds.length || studentIds.length > 300 || !paymentId || !/^20\d{2}\/20\d{2}$/.test(year)) {
    throw new Error('Pilih satu atau beberapa santri, jenis pembayaran, dan tahun pelajaran. Maksimal 300 santri per proses.');
  }
  if (!Number.isFinite(tariff) || tariff < 0 || (!free && tariff <= 0)) {
    throw new Error('Tarif khusus harus lebih dari nol. Untuk membebaskan biaya, centang pilihan GRATIS.');
  }
  const activeStudents = getAllSantri_().filter(s => studentIds.includes(s.id) && s.status.toLowerCase() === 'aktif');
  if (activeStudents.length !== studentIds.length) throw new Error('Satu atau beberapa santri tidak ditemukan atau tidak aktif.');
  const type = readPaymentMasterRows_().find(t => t.id === paymentId);
  if (!type || type.status !== 'Aktif') throw new Error('Jenis pembayaran tidak ditemukan atau sudah nonaktif.');
  if (type.tahunPelajaran !== year) throw new Error('Tahun pelajaran tidak sesuai dengan jenis pembayaran.');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const {rates} = ensurePaymentManagementSheets_();
    const rows = rates.getLastRow() >= 2
      ? rates.getRange(2, 1, rates.getLastRow() - 1, 10).getValues()
      : [];
    const ss = getSpreadsheet_();
    const log = ss.getSheetByName(TRANSACTION_SHEET);
    const transactions = log && log.getLastRow() >= 2
      ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
      : [];

    // Validasi seluruh pilihan terlebih dahulu agar proses multi-santri tidak parsial.
    const plans = activeStudents.map(student => {
      const index = rows.findIndex(r =>
        String(r[1]) === student.id && String(r[3]) === paymentId && String(r[5]) === year
      );
      const previousTariff = index >= 0
        ? Number(rows[index][6]) || 0
        : (type.nama === 'Pembayaran Syahriyyah' && Number(type.tarifUmum) === 0
            ? Number(student.tarif) || 0 : Number(type.tarifUmum) || 0);
      const hasHistory = transactions.some(r => {
        if (String(r[2] || '').trim() !== student.id ||
            String(r[12] || getDefaultAcademicYear_()).trim() !== year) return false;
        let rowType = String(r[10] || '').trim();
        const rowMonth = String(r[6] || '').trim();
        if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
        return rowType === type.nama;
      });
      if (hasHistory && previousTariff !== tariff) {
        throw new Error('Tarif ' + type.nama + ' untuk ' + student.nama +
          ' tidak dapat diubah karena sudah ada transaksi. Riwayat pembayaran harus tetap memakai tarif saat transaksi dicatat.');
      }
      return {student, index};
    });

    const now = new Date();
    plans.forEach(plan => {
      const student = plan.student;
      const row = [
        plan.index >= 0 ? String(rows[plan.index][0]) : 'RATE-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase(),
        student.id, student.nama, type.id, type.nama, year, tariff,
        free ? 'GRATIS' : 'KHUSUS', String(data.keterangan || '').trim(), now
      ];
      if (plan.index >= 0) {
        rates.getRange(plan.index + 2, 1, 1, 10).setValues([row]);
        rows[plan.index] = row;
      } else {
        rates.appendRow(row);
        rows.push(row);
      }
    });

    return {
      ok: true, count: plans.length,
      message: free
        ? plans.length + ' santri berhasil ditetapkan GRATIS untuk pembayaran ' + type.nama + '.'
        : 'Tarif khusus berhasil diterapkan kepada ' + plans.length + ' santri untuk pembayaran ' + type.nama + '.'
    };
  } finally {
    lock.releaseLock();
  }
}
function deleteStudentPaymentRate_(rateId) {
  rateId = String(rateId || '').trim();
  if (!rateId) throw new Error('ID tarif khusus tidak valid.');
  const {rates} = ensurePaymentManagementSheets_();
  if (rates.getLastRow() < 2) throw new Error('Penyesuaian tarif tidak ditemukan.');
  const values = rates.getRange(2, 1, rates.getLastRow() - 1, 10).getValues();
  const index = values.findIndex(r => String(r[0]) === rateId);
  if (index < 0) throw new Error('Penyesuaian tarif tidak ditemukan.');
  const rate = values[index];
  const log = getSpreadsheet_().getSheetByName(TRANSACTION_SHEET);
  const transactions = log && log.getLastRow() >= 2
    ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
    : [];
  const hasHistory = transactions.some(r => {
    if (String(r[2] || '').trim() !== String(rate[1]) ||
        String(r[12] || getDefaultAcademicYear_()).trim() !== String(rate[5])) return false;
    let rowType = String(r[10] || '').trim();
    const rowMonth = String(r[6] || '').trim();
    if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
    return rowType === String(rate[4] || '');
  });
  if (hasHistory) throw new Error('Penyesuaian tarif tidak dapat dihapus karena sudah ada transaksi. Perubahan akan mengubah perhitungan riwayat pembayaran.');
  rates.deleteRow(index + 2);
  return {ok: true, message: 'Penyesuaian tarif dihapus. Santri kembali mengikuti tarif umum.'};
}

function getEffectiveStudentPaymentRate_(student, type, year, rateRows) {
  const sourceRows = Array.isArray(rateRows) ? rateRows : readStudentPaymentRates_();
  const override = sourceRows.find(r =>
    r.idSantri === student.id && r.idPembayaran === type.id && r.tahunPelajaran === year
  );
  if (override) return {tarif: override.tarif, status: override.statusTarif, khusus: true};
  const fallback = type.nama === 'Pembayaran Syahriyyah' && Number(type.tarifUmum) === 0
    ? Number(student.tarif) || 0
    : Number(type.tarifUmum) || 0;
  return {tarif: fallback, status: 'Umum', khusus: false};
}

function getStudentPaymentOptions_(studentId) {
  const id = String(studentId || '').trim();
  if (!id) throw new Error('ID santri wajib tersedia.');
  const student = getAllSantri_().find(s =>
    s.id === id && s.status.toLowerCase() === 'aktif'
  );
  if (!student) throw new Error('Santri aktif tidak ditemukan.');

  const currentYear = getDefaultAcademicYear_();
  const allTypes = readPaymentMasterRows_();
  const types = allTypes.filter(t => t.status === 'Aktif' && t.tahunPelajaran === currentYear);
  const syahriyyahYear = getStudentUnpaidAcademicYear_(id).tahunPelajaran;
  const yearToRead = type => type.nama === 'Pembayaran Syahriyyah' ? syahriyyahYear : type.tahunPelajaran;
  const overrides = readStudentPaymentRates_();
  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  const tx = log && log.getLastRow() >= 2
    ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
    : [];
  const monthNames = Object.keys(MONTH_COLUMNS);
  const options = types.map(type => {
    const year = yearToRead(type);
    const rateType = type.nama === 'Pembayaran Syahriyyah'
      ? (allTypes.find(t => t.nama === type.nama && t.tahunPelajaran === year) || {
          id: 'PAY-SYAHRIYYAH-' + year.replace('/', '-'), nama: 'Pembayaran Syahriyyah',
          skema: 'Bulanan', tahunPelajaran: year, tarifUmum: 0, status: 'Aktif'
        })
      : type;
    const override = overrides.find(r =>
      r.idSantri === student.id && r.idPembayaran === rateType.id && r.tahunPelajaran === year
    );
    const rate = override
      ? {tarif: override.tarif, status: override.statusTarif, khusus: true}
      : {
          tarif: rateType.nama === 'Pembayaran Syahriyyah' && Number(rateType.tarifUmum) === 0
            ? Number(student.tarif) || 0 : Number(rateType.tarifUmum) || 0,
          status: 'Umum', khusus: false
        };
    const paidByMonth = {};
    monthNames.forEach(m => paidByMonth[m] = 0);
    let totalPaid = 0;
    tx.forEach(r => {
      const rowMonth = String(r[6] || '').trim();
      let rowType = String(r[10] || '').trim();
      if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
      if (String(r[2] || '').trim() !== student.id ||
          rowType !== type.nama ||
          String(r[12] || currentYear).trim() !== year) return;
      const amount = Number(r[7]) || 0;
      totalPaid += amount;
      if (MONTH_COLUMNS[rowMonth]) paidByMonth[rowMonth] += amount;
    });

    if (type.nama === 'Pembayaran Syahriyyah' && year === currentYear) {
      const source = getSourceSheet_();
      const legacy = source.getRange(student.row, MONTH_COLUMNS.Juli, 1, 12).getValues()[0];
      monthNames.forEach((month, index) => {
        const legacyAmount = Number(String(legacy[index] || 0).replace(/[^0-9.-]/g, '')) || 0;
        if (legacyAmount > paidByMonth[month]) {
          totalPaid += legacyAmount - paidByMonth[month];
          paidByMonth[month] = legacyAmount;
        }
      });
    }

    const monthly = type.skema === 'Bulanan';
    const unpaidMonths = monthly && rate.tarif > 0
      ? monthNames.filter(m => paidByMonth[m] < rate.tarif)
      : [];
    const paid = totalPaid;
    const remaining = Math.max(0, rate.tarif - paid);
    const status = rate.tarif <= 0 ? 'GRATIS'
      : monthly
        ? (unpaidMonths.length ? (unpaidMonths.some(m => paidByMonth[m] > 0) ? 'BELUM LUNAS' : 'BELUM BAYAR') : 'LUNAS')
        : (remaining <= 0 ? 'LUNAS' : paid > 0 ? 'BELUM LUNAS' : 'BELUM BAYAR');

    return {
      id: rateType.id, nama: type.nama, skema: type.skema, tahunPelajaran: year,
      tarif: rate.tarif, sumberTarif: rate.khusus ? rate.status : 'Umum',
      dibayar: paid, sisa: monthly ? monthNames.reduce((sum, month) => sum + Math.max(0, rate.tarif - (Number(paidByMonth[month]) || 0)), 0) : remaining,
      status, gratis: rate.tarif <= 0, dapatDibayar: rate.tarif > 0 && (monthly ? unpaidMonths.length > 0 : remaining > 0),
      rincianBulan: monthly ? monthNames.map(month => ({
        bulan: month, nominalDibayar: paidByMonth[month],
        sisa: Math.max(0, rate.tarif - paidByMonth[month]),
        status: rate.tarif <= 0 ? 'GRATIS' : paidByMonth[month] >= rate.tarif ? 'LUNAS' : paidByMonth[month] > 0 ? 'BELUM LUNAS' : 'BELUM BAYAR'
      })) : []
    };
  });

  return {student: {id: student.id, nama: student.nama}, options, currentYear};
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
  const isLainnya = jenis === 'Lainnya';
  const isSyahriyyah = jenis === 'Pembayaran Syahriyyah';
  const tahunPelajaran = String(data.tahunPelajaran || '').trim();
  const keterangan = String(data.keterangan || '').trim();

  ['tanggal', 'identitas', 'metode', 'penerima', 'tahunPelajaran'].forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi semua kolom wajib.');
  });
  if (!/^20\d{2}\/20\d{2}$/.test(tahunPelajaran)) throw new Error('Tahun pelajaran tidak valid.');

  const key = String(data.identitas).trim().toLowerCase();
  const santri = getSantriList_().find(s =>
    s.id.toLowerCase() === key || s.nama.toLowerCase() === key
  );
  if (!santri) throw new Error('Santri tidak ditemukan atau berstatus Nonaktif.');

  let paymentType = null;
  if (!isLainnya) {
    const paymentId = String(data.paymentTypeId || '').trim();
    const masterTypes = readPaymentMasterRows_();
    const requestedType = masterTypes.find(t => paymentId && t.id === paymentId);
    if (isSyahriyyah) {
      paymentType = masterTypes.find(t => t.nama === jenis && t.tahunPelajaran === tahunPelajaran) || requestedType;
      if (!paymentType && paymentId === 'PAY-SYAHRIYYAH-' + tahunPelajaran.replace('/', '-')) {
        paymentType = {
          id: paymentId, nama: 'Pembayaran Syahriyyah', skema: 'Bulanan',
          tahunPelajaran, tarifUmum: 0, status: 'Aktif'
        };
      }
    } else {
      paymentType = requestedType || masterTypes.find(t => t.nama === jenis && t.tahunPelajaran === tahunPelajaran);
    }
    if (!paymentType || paymentType.nama !== jenis) throw new Error('Jenis pembayaran tidak ditemukan. Muat ulang daftar jenis pembayaran.');
    if (paymentType.status !== 'Aktif' && !(isSyahriyyah && tahunPelajaran !== getDefaultAcademicYear_())) {
      throw new Error('Jenis pembayaran ini sudah dinonaktifkan.');
    }
    if (paymentType.tahunPelajaran !== tahunPelajaran) throw new Error('Tahun pelajaran tidak sesuai dengan jenis pembayaran yang dipilih.');
  }

  const isMonthly = !isLainnya && paymentType.skema === 'Bulanan';
  const tariffInfo = !isLainnya
    ? getEffectiveStudentPaymentRate_(santri, paymentType, tahunPelajaran)
    : null;
  const tariff = tariffInfo ? Number(tariffInfo.tarif) || 0 : 0;

  let rincianLainnya = [];
  let allocations = [];
  let nominal = 0;

  if (isMonthly) {
    if (Array.isArray(data.rincianBulan) && data.rincianBulan.length) {
      allocations = data.rincianBulan.map(item => ({
        bulan: String(item && item.bulan || '').trim(),
        nominal: Number(item && item.nominal)
      }));
    } else {
      const legacyMonth = String(data.bulan || '').trim();
      allocations = [{bulan: legacyMonth, nominal: Number(data.nominal)}];
    }
    if (!allocations.length) throw new Error('Pilih minimal satu bulan pembayaran.');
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
  } else if (isLainnya) {
    if (Array.isArray(data.rincianLainnya) && data.rincianLainnya.length) {
      if (data.rincianLainnya.length > 30) throw new Error('Maksimal 30 jenis pembayaran dalam satu kwitansi.');
      rincianLainnya = data.rincianLainnya.map(item => ({
        jenis: String(item && (item.jenis || item.keterangan || item.nama) || '').trim(),
        nominal: Number(item && item.nominal)
      }));
    } else {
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
  } else {
    nominal = Number(data.nominal);
    if (!Number.isFinite(nominal) || nominal <= 0) throw new Error('Nominal pembayaran harus lebih dari 0.');
  }

  const ss = getSpreadsheet_();
  const sh = getSourceSheet_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const defaultYear = getDefaultAcademicYear_();
    const updatesCurrentYearSummary = isSyahriyyah && tahunPelajaran === defaultYear;
    let balancesByMonth = {};
    let totalAlreadyPaid = 0;

    // Pemeriksaan di dalam lock mencegah pembayaran ganda dan kelebihan bayar.
    const existingLog = ss.getSheetByName(TRANSACTION_SHEET);
    const existingRows = existingLog && existingLog.getLastRow() >= 2
      ? existingLog.getRange(2, 1, existingLog.getLastRow() - 1, 14).getValues()
      : [];

    if (isMonthly) {
      Object.keys(MONTH_COLUMNS).forEach(month => {
        balancesByMonth[month] = {dibayar: 0, tarif};
      });
      existingRows.forEach(r => {
        const rowId = String(r[2] || '').trim();
        let rowType = String(r[10] || '').trim();
        const rowMonth = String(r[6] || '').trim();
        if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
        const rowYear = String(r[12] || defaultYear).trim();
        if (rowId !== santri.id || rowType !== jenis || rowYear !== tahunPelajaran) return;
        const month = rowMonth;
        if (MONTH_COLUMNS[month]) {
          balancesByMonth[month].dibayar += Number(r[7]) || 0;
        }
      });

      if (isSyahriyyah && tahunPelajaran === defaultYear) {
        const source = getSourceSheet_();
        const legacy = source.getRange(santri.row, MONTH_COLUMNS.Juli, 1, 12).getValues()[0];
        Object.keys(MONTH_COLUMNS).forEach((month, index) => {
          const oldAmount = Number(String(legacy[index] || 0).replace(/[^0-9.-]/g, '')) || 0;
          if (oldAmount > balancesByMonth[month].dibayar) {
            balancesByMonth[month].dibayar = oldAmount;
          }
        });
      }

      if (tariff <= 0) throw new Error('Santri mendapat tarif GRATIS untuk ' + jenis + '. Pembayaran tidak dapat dicatat.');
      allocations.forEach(item => {
        const balance = balancesByMonth[item.bulan] || {dibayar: 0, tarif};
        const paid = Number(balance.dibayar) || 0;
        if (paid >= tariff) throw new Error('Tagihan ' + jenis + ' bulan ' + item.bulan + ' sudah LUNAS.');
        const remaining = Math.max(0, tariff - paid);
        if (item.nominal > remaining) {
          throw new Error('Nominal ' + item.bulan + ' melebihi sisa tagihan. Sisa: Rp ' + remaining.toLocaleString('id-ID') + '.');
        }
      });
    } else if (!isLainnya) {
      existingRows.forEach(r => {
        const rowId = String(r[2] || '').trim();
        const rowType = String(r[10] || '').trim();
        const rowYear = String(r[12] || defaultYear).trim();
        if (rowId === santri.id && rowType === jenis && rowYear === tahunPelajaran) {
          totalAlreadyPaid += Number(r[7]) || 0;
        }
      });
      if (tariff <= 0) throw new Error('Santri mendapat tarif GRATIS untuk ' + jenis + '. Pembayaran tidak dapat dicatat.');
      const remaining = Math.max(0, tariff - totalAlreadyPaid);
      if (remaining <= 0) throw new Error('Tagihan ' + jenis + ' sudah LUNAS.');
      if (nominal > remaining) {
        throw new Error('Nominal melebihi sisa tagihan ' + jenis + '. Sisa: Rp ' + remaining.toLocaleString('id-ID') + '.');
      }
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

    const transactionRows = isMonthly
      ? allocations.map(item => [
          new Date(), data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
          item.bulan, item.nominal, data.metode, receiver,
          jenis, '', tahunPelajaran, nomorKwitansi
        ])
      : isLainnya
        ? rincianLainnya.map(item => [
            new Date(), data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
            '', item.nominal, data.metode, receiver,
            jenis, item.jenis, tahunPelajaran, nomorKwitansi
          ])
        : [[
            new Date(), data.tanggal, santri.id, santri.nama, santri.unit, santri.kelas,
            '', nominal, data.metode, receiver,
            jenis, '', tahunPelajaran, nomorKwitansi
          ]];

    const sourceOriginals = [];
    let recap = null;
    let recapStartRow = 0;
    try {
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
    const receiptMessage = isMonthly
      ? (updatesCurrentYearSummary
        ? 'Pembayaran ' + jenis + ' berhasil disimpan dan rekap utama diperbarui.'
        : 'Pembayaran ' + jenis + ' berhasil disimpan untuk tahun pelajaran ' + tahunPelajaran + '.')
      : isLainnya
        ? 'Pembayaran Lainnya berhasil disimpan ke rekap khusus.'
        : 'Pembayaran ' + jenis + ' berhasil disimpan.';
    return {
      ok: true, message: receiptMessage,
      santri: santri.nama, jenisPembayaran: jenis, nomorKwitansi,
      idSantri: santri.id, unit: santri.unit, kelas: santri.kelas,
      bulan: isMonthly ? monthNames.join(', ') : '',
      bulanList: isMonthly ? monthNames : [],
      rincianBulan: isMonthly ? allocations : [],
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
  const lainnya = rows.filter(r => String(r[10] || '') !== 'Pembayaran Syahriyyah')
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
 * Rekap status pembayaran per santri berdasarkan tahun pelajaran,
 * unit, kelas, bulan, dan jenis pembayaran.
 * Skema Bulanan: lunas jika seluruh bulan dalam filter telah lunas;
 * jika hanya sebagian yang lunas, status menjadi Belum Lunas.
 * Lainnya: sudah bayar jika ada transaksi sesuai filter.
 */
function getPaymentStatusReport_(filters) {
  filters = filters || {};
  const year = String(filters.tahunPelajaran || getDefaultAcademicYear_()).trim();
  const jenisFilter = String(filters.jenis || '').trim();
  const monthFilter = String(filters.bulan || '').trim();
  const unitFilter = String(filters.unit || '').trim();
  const classFilter = String(filters.kelas || '').trim();

  const students = getAllSantri_().filter(s =>
    s.status.toLowerCase() === 'aktif' &&
    (!unitFilter || s.unit === unitFilter) &&
    (!classFilter || s.kelas === classFilter)
  );
  const ss = getSpreadsheet_();
  const log = ss.getSheetByName(TRANSACTION_SHEET);
  const transactions = log && log.getLastRow() >= 2
    ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
    : [];
  const monthNames = Object.keys(MONTH_COLUMNS);
  const defaultYear = getDefaultAcademicYear_();
  const typeMap = {};
  readPaymentMasterRowsIfExists_().forEach(t => {
    if (t.tahunPelajaran === year) typeMap[t.nama] = t;
  });
  const studentRateRows = readStudentPaymentRatesIfExists_();
  const paidByStudent = {};
  students.forEach(st => {
    paidByStudent[st.id] = {byMonth: {}, byTypeMonth: {}, byTypeTotal: {}, allTotal: 0};
    monthNames.forEach(m => paidByStudent[st.id].byMonth[m] = 0);
  });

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
    const amount = Number(r[7]) || 0;
    const item = paidByStudent[id];
    item.allTotal += amount;
    item.byTypeTotal[type] = (item.byTypeTotal[type] || 0) + amount;
    if (!item.byTypeMonth[type]) {
      item.byTypeMonth[type] = {};
      monthNames.forEach(m => item.byTypeMonth[type][m] = 0);
    }
    if (MONTH_COLUMNS[month]) item.byTypeMonth[type][month] += amount;
    if (type === 'Pembayaran Syahriyyah' && MONTH_COLUMNS[month]) {
      item.byMonth[month] += amount;
    }
  });

  // Kolom Juli-Juni adalah sumber cadangan Syahriyyah untuk tahun database utama.
  if (year === defaultYear && (!jenisFilter || jenisFilter === 'Pembayaran Syahriyyah')) {
    const source = getSourceSheet_();
    students.forEach(st => {
      const item = paidByStudent[st.id];
      monthNames.forEach(month => {
        const loggedAmount = Number(item.byMonth[month] || 0);
        const cellValue = source.getRange(st.row, MONTH_COLUMNS[month]).getValue();
        const sourceAmount = Number(String(cellValue || 0).replace(/[^0-9.-]/g, '')) || 0;
        if (sourceAmount > loggedAmount) {
          const diff = sourceAmount - loggedAmount;
          item.byMonth[month] = sourceAmount;
          item.allTotal += diff;
          item.byTypeTotal['Pembayaran Syahriyyah'] = (item.byTypeTotal['Pembayaran Syahriyyah'] || 0) + diff;
          if (!item.byTypeMonth['Pembayaran Syahriyyah']) {
            item.byTypeMonth['Pembayaran Syahriyyah'] = {};
            monthNames.forEach(m => item.byTypeMonth['Pembayaran Syahriyyah'][m] = 0);
          }
          item.byTypeMonth['Pembayaran Syahriyyah'][month] = sourceAmount;
        }
      });
    });
  }

  const rows = students.map(st => {
    const item = paidByStudent[st.id];
    const masterType = typeMap[jenisFilter] || null;
    const isSyahriyyah = jenisFilter === 'Pembayaran Syahriyyah';
    const isManualOther = jenisFilter === 'Lainnya';
    const isManagedType = !!masterType;
    const selectedTypeMonthly = masterType && masterType.skema === 'Bulanan';
    const selectedTypeRate = isSyahriyyah
      ? getEffectiveStudentPaymentRate_(st, masterType || {
          id: 'PAY-SYAHRIYYAH-' + year.replace('/', '-'), nama: 'Pembayaran Syahriyyah', tarifUmum: 0
        }, year, studentRateRows).tarif
      : isManagedType
        ? getEffectiveStudentPaymentRate_(st, masterType, year, studentRateRows).tarif
        : Number(st.tarif) || 0;

    const selectedTypeMonths = jenisFilter
      ? ((item.byTypeMonth[jenisFilter] || {}))
      : null;
    const monthlyAmounts = monthNames.map(month =>
      isSyahriyyah ? Number(item.byMonth[month] || 0)
        : jenisFilter ? Number((selectedTypeMonths && selectedTypeMonths[month]) || 0)
          : Number(item.byMonth[month] || 0) + Object.keys(item.byTypeMonth).filter(t => t !== 'Pembayaran Syahriyyah')
              .reduce((sum, t) => sum + Number(item.byTypeMonth[t][month] || 0), 0)
    );
    const selectedMonths = monthFilter ? [monthFilter] : monthNames;
    const paidForType = jenisFilter
      ? Number(item.byTypeTotal[jenisFilter] || 0)
      : Number(item.allTotal || 0);
    const paidForTypeMonths = selectedMonths.reduce((sum, month) =>
      sum + Number(isSyahriyyah ? item.byMonth[month] : jenisFilter
        ? ((selectedTypeMonths && selectedTypeMonths[month]) || 0)
        : monthlyAmounts[monthNames.indexOf(month)] || 0), 0);

    const monthlyType = isSyahriyyah || selectedTypeMonthly;
    let status = 'Belum Bayar';
    let paidAmount = paidForType;
    if (isManualOther) {
      paidAmount = monthFilter ? paidForTypeMonths : paidForType;
      status = paidAmount > 0 ? 'Sudah Bayar' : 'Belum Bayar';
    } else if (isManagedType || isSyahriyyah) {
      if (selectedTypeRate <= 0) {
        status = 'GRATIS';
      } else if (monthlyType) {
        const checkedMonths = monthFilter ? [monthFilter] : monthNames;
        const monthPaid = checkedMonths.map(m => Number(
          isSyahriyyah ? item.byMonth[m] : ((selectedTypeMonths && selectedTypeMonths[m]) || 0)
        ));
        const hasAny = monthPaid.some(v => v > 0);
        const allFull = selectedTypeRate > 0 && monthPaid.length > 0 &&
          monthPaid.every(v => v >= selectedTypeRate);
        paidAmount = monthPaid.reduce((sum, v) => sum + v, 0);
        status = allFull ? 'Lunas' : hasAny ? 'Belum Lunas' : 'Belum Bayar';
      } else {
        const remaining = Math.max(0, selectedTypeRate - paidForType);
        status = selectedTypeRate <= 0 ? 'GRATIS'
          : remaining <= 0 ? 'Lunas'
            : paidForType > 0 ? 'Belum Lunas' : 'Belum Bayar';
      }
    } else {
      paidAmount = monthFilter ? paidForTypeMonths : paidForType;
      status = paidAmount > 0 ? 'Sudah Bayar' : 'Belum Bayar';
    }

    const rincianBulan = monthNames.map((month, index) => {
      const amount = monthlyAmounts[index];
      let monthStatus;
      if (monthlyType && (isManagedType || isSyahriyyah)) {
        monthStatus = selectedTypeRate <= 0 ? 'GRATIS'
          : amount >= selectedTypeRate ? 'Lunas'
            : amount > 0 ? 'Belum Lunas' : 'Belum Bayar';
      } else {
        monthStatus = amount > 0 ? 'Sudah Bayar' : 'Belum Bayar';
      }
      return {
        bulan: month,
        nominalSyahriyyah: isSyahriyyah ? amount : 0,
        nominalLainnya: !isSyahriyyah ? amount : 0,
        nominal: amount,
        status: monthStatus
      };
    });

    return {
      id: st.id, nama: st.nama, unit: st.unit, kelas: st.kelas,
      tarif: selectedTypeRate, dibayar: paidAmount, status,
      skema: monthlyType ? 'Bulanan' : 'Sekali Bayar',
      rincianBulan
    };
  });

  return {
    rows,
    totalSantri: rows.length,
    lunas: rows.filter(r => r.status === 'Lunas' || r.status === 'Sudah Bayar').length,
    belumLunas: rows.filter(r => r.status === 'Belum Lunas').length,
    belumBayar: rows.filter(r => r.status === 'Belum Bayar').length,
    gratis: rows.filter(r => r.status === 'GRATIS').length,
    totalDibayar: rows.reduce((sum, r) => sum + r.dibayar, 0),
    mode: jenisFilter || 'Semua jenis',
    keterangan: jenisFilter
      ? 'Status dan rincian mengikuti jenis pembayaran yang dipilih. Untuk skema Bulanan, rincian menampilkan status Juli–Juni; untuk Sekali Bayar, status mengikuti total tagihan.'
      : 'Ringkasan mencakup seluruh jenis pembayaran yang tercatat pada tahun pelajaran ini.'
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
  const values = log.getRange(2, 1, last - 1, 13).getValues();
  return values.map((r, i) => ({
    row: i + 2,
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
    jenisPembayaran: String(r[10] || 'Pembayaran Syahriyyah'),
    keterangan: String(r[11] || ''),
    tahunPelajaran: String(r[12] || '')
  })).reverse();
}

function updatePayment_(data) {
  if (!data || !Number.isInteger(Number(data.row)) || Number(data.row) < 2) {
    throw new Error('Transaksi yang akan diedit tidak valid.');
  }
  const jenis = String(data.jenisPembayaran || '').trim();
  const isLainnya = jenis === 'Lainnya';
  ['tanggal', 'identitas', 'nominal', 'metode', 'penerima'].forEach(k => {
    if (!String(data[k] || '').trim()) throw new Error('Mohon lengkapi semua kolom wajib.');
  });
  const newYear = String(data.tahunPelajaran || getDefaultAcademicYear_()).trim();
  if (!/^20\d{2}\/20\d{2}$/.test(newYear)) throw new Error('Tahun pelajaran tidak valid.');
  const bulan = String(data.bulan || '').trim();
  const keterangan = String(data.keterangan || '').trim();
  const nominal = Number(data.nominal);
  if (!Number.isFinite(nominal) || nominal <= 0) throw new Error('Nominal harus lebih dari 0.');
  if (isLainnya && !keterangan) throw new Error('Keterangan pembayaran wajib diisi.');

  const ss = getSpreadsheet_();
  const log = ensureTransactionSheet_(ss);
  const row = Number(data.row);
  if (row > log.getLastRow()) throw new Error('Transaksi tidak ditemukan.');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const old = log.getRange(row, 1, 1, 14).getValues()[0];
    const oldId = String(old[2] || '').trim();
    const oldName = String(old[3] || '').trim();
    const oldMonth = String(old[6] || '').trim();
    const oldTypeRaw = String(old[10] || '').trim();
    const oldType = oldTypeRaw || (MONTH_COLUMNS[oldMonth] ? 'Pembayaran Syahriyyah' : 'Lainnya');
    const oldAmount = Number(old[7]) || 0;
    const oldYear = String(old[12] || getDefaultAcademicYear_()).trim();
    const defaultYear = getDefaultAcademicYear_();

    const santriList = getSantriList_();
    const key = String(data.identitas).trim().toLowerCase();
    const santri = santriList.find(s => s.id.toLowerCase() === key || s.nama.toLowerCase() === key);
    if (!santri) throw new Error('Santri tidak ditemukan. Gunakan ID atau nama santri yang terdaftar.');

    const allMasterTypes = readPaymentMasterRows_();
    let masterType = !isLainnya
      ? allMasterTypes.find(t => t.nama === jenis && t.tahunPelajaran === newYear)
      : null;
    if (!isLainnya && !masterType && jenis === 'Pembayaran Syahriyyah') {
      masterType = {
        id: 'PAY-SYAHRIYYAH-' + newYear.replace('/', '-'),
        nama: 'Pembayaran Syahriyyah', skema: 'Bulanan',
        tahunPelajaran: newYear, tarifUmum: 0,
        status: newYear === defaultYear ? 'Aktif' : 'Nonaktif'
      };
    }
    if (!isLainnya && !masterType) {
      throw new Error('Jenis pembayaran tidak ditemukan pada master pembayaran untuk tahun yang dipilih.');
    }
    if (!isLainnya && masterType.status !== 'Aktif' &&
        !(jenis === 'Pembayaran Syahriyyah' && newYear !== defaultYear)) {
      throw new Error('Jenis pembayaran Nonaktif tidak dapat digunakan untuk transaksi baru atau perubahan kategori.');
    }
    const isMonthly = !isLainnya && masterType.skema === 'Bulanan';
    if (isMonthly && !MONTH_COLUMNS[bulan]) throw new Error('Bulan pembayaran tidak valid.');

    const source = ss.getSheetByName(SOURCE_SHEET);
    if (!source) throw new Error('Sheet sumber tidak ditemukan.');
    const tariffInfo = !isLainnya
      ? getEffectiveStudentPaymentRate_(santri, masterType || {
          id: 'PAY-SYAHRIYYAH-' + defaultYear.replace('/', '-'),
          nama: 'Pembayaran Syahriyyah', tarifUmum: 0
        }, newYear)
      : null;
    const tariff = tariffInfo ? Number(tariffInfo.tarif) || 0 : 0;

    const allRows = log.getLastRow() >= 2
      ? log.getRange(2, 1, log.getLastRow() - 1, 14).getValues()
      : [];
    let paidBefore = 0;
    const paidByMonth = {};
    Object.keys(MONTH_COLUMNS).forEach(m => paidByMonth[m] = 0);
    allRows.forEach((r, index) => {
      if (index + 2 === row) return; // keluarkan transaksi yang sedang diedit
      if (String(r[2] || '').trim() !== santri.id) return;
      let rowType = String(r[10] || '').trim();
      const rowMonth = String(r[6] || '').trim();
      if (!rowType && MONTH_COLUMNS[rowMonth]) rowType = 'Pembayaran Syahriyyah';
      if (rowType !== jenis || String(r[12] || defaultYear).trim() !== newYear) return;
      const amount = Number(r[7]) || 0;
      paidBefore += amount;
      if (MONTH_COLUMNS[rowMonth]) paidByMonth[rowMonth] += amount;
    });

    if (!isLainnya) {
      if (tariff <= 0) throw new Error('Tarif santri untuk jenis pembayaran ini GRATIS. Transaksi tidak dapat disimpan.');
      if (isMonthly) {
        const previousForMonth = paidByMonth[bulan] || 0;
        if (jenis === 'Pembayaran Syahriyyah' && newYear === defaultYear) {
          let legacyAmount = Number(String(source.getRange(santri.row, MONTH_COLUMNS[bulan]).getValue() || 0).replace(/[^0-9.-]/g, '')) || 0;
          const oldStudentSame = oldId === santri.id;
          if (oldType === 'Pembayaran Syahriyyah' && oldYear === defaultYear && oldStudentSame && oldMonth === bulan) {
            legacyAmount = Math.max(0, legacyAmount - oldAmount);
          }
          if (legacyAmount > previousForMonth) paidByMonth[bulan] = legacyAmount;
        }
        const paid = Number(paidByMonth[bulan]) || 0;
        const remaining = Math.max(0, tariff - paid);
        if (remaining <= 0) throw new Error('Tagihan bulan ' + bulan + ' sudah LUNAS.');
        if (nominal > remaining) throw new Error('Nominal melebihi sisa tagihan bulan ' + bulan + ': Rp ' + remaining.toLocaleString('id-ID') + '.');
      } else {
        const remaining = Math.max(0, tariff - paidBefore);
        if (remaining <= 0) throw new Error('Tagihan ' + jenis + ' sudah LUNAS.');
        if (nominal > remaining) throw new Error('Nominal melebihi sisa tagihan ' + jenis + ': Rp ' + remaining.toLocaleString('id-ID') + '.');
      }
    }

    // Kembalikan nilai transaksi Syahriyyah lama, jika memang masuk ke rekap utama.
    if (oldType === 'Pembayaran Syahriyyah' && oldYear === defaultYear && MONTH_COLUMNS[oldMonth]) {
      const oldStudent = santriList.find(s => s.id === oldId) ||
        santriList.find(s => s.nama.toLowerCase() === oldName.toLowerCase());
      if (oldStudent) {
        const cell = source.getRange(oldStudent.row, MONTH_COLUMNS[oldMonth]);
        const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
        cell.setValue(Math.max(0, current - oldAmount));
      }
    }
    if (jenis === 'Pembayaran Syahriyyah' && newYear === defaultYear) {
      const cell = source.getRange(santri.row, MONTH_COLUMNS[bulan]);
      const current = Number(String(cell.getValue() || 0).toString().replace(/[^0-9.-]/g, '')) || 0;
      cell.setValue(current + nominal);
    }

    let audit = ss.getSheetByName('Audit Edit Pembayaran');
    if (!audit) {
      audit = ss.insertSheet('Audit Edit Pembayaran');
      audit.appendRow(['Waktu Edit','Baris Transaksi','ID Lama','Nama Lama','Jenis Lama','Bulan Lama','Nominal Lama','ID Baru','Nama Baru','Jenis Baru','Bulan Baru','Nominal Baru','Editor']);
      audit.setFrozenRows(1);
    }
    audit.appendRow([
      new Date(), row, oldId, oldName, oldType, oldMonth, oldAmount,
      santri.id, santri.nama, jenis, isMonthly ? bulan : '', nominal,
      Session.getActiveUser().getEmail() || 'Pengguna aplikasi'
    ]);

    log.getRange(row, 1, 1, 13).setValues([[
      old[0] || new Date(), data.tanggal, santri.id, santri.nama,
      santri.unit, santri.kelas, isMonthly ? bulan : '', nominal,
      data.metode, String(data.penerima).trim(), jenis,
      isLainnya ? keterangan : '', newYear
    ]]);
    log.getRange(row, 8).setNumberFormat('"Rp" #,##0');
    return {ok:true, message:'Perubahan pembayaran berhasil disimpan dan dicatat pada audit pembayaran.'};
  } finally {
    lock.releaseLock();
  }
}