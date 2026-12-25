/**
 * MyLife AI v1.0.0 - titik masuk Google Apps Script.
 *
 * Fungsi yang bisa dijalankan manual dari editor Apps Script (pilih nama fungsi lalu klik "Run"):
 *   1. initializeDatabase()       -> membuat Google Sheets + 5 sheet + header (jalankan PERTAMA)
 *   2. showConfigStatus()         -> memeriksa pengaturan Script Properties (tanpa menampilkan secret)
 *   3. checkGeminiModels()        -> daftar model Gemini yang tersedia untuk API key Anda
 *   4. testGeminiConnection()     -> uji satu permintaan ke Gemini
 *   5. verifyDatabase()           -> memeriksa sheet dan header
 *   6. sendHelloWorldTemplate()   -> uji kirim WhatsApp (template hello_world) ke nomor admin pertama
 *
 * doGet/doPost dipanggil otomatis oleh Google saat web app menerima permintaan.
 */

function doGet(e) {
  return ApiRouter.handleGet(e);
}

function doPost(e) {
  return ApiRouter.handlePost(e);
}

/** Langkah 1: buat database. Aman dijalankan berulang (tidak menimpa data). */
function initializeDatabase() {
  var report = Db.initialize();
  Log.info('setup', 'db_initialized', 'Database siap.', report);
  Log.flush();
  console.log('Database siap. Spreadsheet: ' + report.url);
  console.log('Sheet dibuat: ' + (report.sheetsCreated.join(', ') || '-') + ' | sudah ada: ' + (report.sheetsOk.join(', ') || '-'));
  return report;
}

function verifyDatabase() {
  var result = Db.verify();
  console.log(result.ok ? 'Database OK.' : 'Masalah database: ' + result.problems.join('; '));
  return result;
}

/** Menampilkan status konfigurasi tanpa membuka nilai secret. */
function showConfigStatus() {
  Config.reset();
  var check = Config.validate();
  Config.status().forEach(function (s) {
    console.log((s.required ? '[WAJIB] ' : '        ') + s.key + ' = ' + s.value);
  });
  check.errors.forEach(function (m) { console.error('ERROR: ' + m); });
  check.warnings.forEach(function (m) { console.warn('PERINGATAN: ' + m); });
  console.log(check.ok ? 'Konfigurasi wajib lengkap.' : 'Konfigurasi BELUM lengkap. Perbaiki ERROR di atas.');
  return check;
}

function checkGeminiModels() {
  var models = GeminiService.listModels();
  console.log('Model yang mendukung generateContent (' + models.length + '):\n' + models.join('\n'));
  console.log('GEMINI_MODEL saat ini: ' + Config.get('GEMINI_MODEL') + ' | cadangan: ' + (Config.get('GEMINI_FALLBACK_MODEL') || '-'));
  return models;
}

function testGeminiConnection() {
  var out = GeminiService.generate({
    systemPrompt: 'Jawab singkat.',
    messages: [{ role: 'user', text: 'Balas dengan satu kata: OK' }]
  });
  console.log('Gemini merespons (' + out.model + '): ' + out.text);
  return out.text;
}

/** Mengirim template "hello_world" (disediakan Meta) ke nomor admin/allowed pertama. */
function sendHelloWorldTemplate() {
  var numbers = UserService.allowedNumbers();
  if (!numbers.length) throw new AppError('CONFIG_MISSING', 'Isi ALLOWED_NUMBERS atau ADMIN_NUMBERS terlebih dahulu.');
  var res = WhatsAppAdapter.sendTemplate(numbers[0], 'hello_world', 'en_US');
  console.log('Template terkirim ke ' + Utils.maskPhone(numbers[0]) + ': ' + JSON.stringify(res));
  return res;
}
