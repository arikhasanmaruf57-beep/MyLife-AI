/**
 * Konstanta global MyLife AI.
 *
 * CATATAN UNTUK PEMULA:
 * Google Apps Script menggabungkan semua file .js di folder src/ menjadi SATU scope global.
 * Karena itu tidak ada "import"/"export" di proyek ini. Semua modul adalah variabel global
 * yang dideklarasikan dengan `var` dan TIDAK menjalankan kode dari file lain saat dimuat,
 * sehingga urutan file tidak berpengaruh.
 */

var APP = {
  NAME: 'MyLife AI',
  VERSION: '1.0.0',
  TAGLINE: 'Asisten AI pribadi di WhatsApp'
};

/** Nama sheet di Google Sheets. */
var SHEETS = {
  USERS: 'USERS',
  CHAT_HISTORY: 'CHAT_HISTORY',
  USER_SETTINGS: 'USER_SETTINGS',
  CONVERSATIONS: 'CONVERSATIONS',
  BOT_LOGS: 'BOT_LOGS'
};

/**
 * Skema kolom setiap sheet. URUTAN KOLOM TIDAK BOLEH DIUBAH setelah database dibuat.
 * Semua sel disimpan sebagai teks agar nomor telepon tidak berubah menjadi angka
 * dan isi pesan yang diawali "=" tidak dieksekusi sebagai rumus.
 */
var SCHEMA = {
  USERS: ['phone', 'display_name', 'role', 'status', 'created_at', 'last_seen_at', 'total_messages'],
  CHAT_HISTORY: ['id', 'conversation_id', 'phone', 'seq', 'role', 'content', 'message_id', 'created_at'],
  USER_SETTINGS: ['phone', 'persona', 'memory_enabled', 'context_limit', 'updated_at'],
  CONVERSATIONS: [
    'conversation_id', 'phone', 'status', 'summary', 'summarized_seq',
    'last_seq', 'message_count', 'created_at', 'updated_at'
  ],
  BOT_LOGS: ['timestamp', 'level', 'component', 'phone', 'event', 'message', 'details']
};

/**
 * Daftar seluruh pengaturan yang dibaca dari Script Properties.
 * type: string | int | float | bool | list (dipisah koma)
 * secret: true => nilainya tidak pernah ditampilkan/dicatat di log.
 */
var CONFIG_SPEC = [
  // ---- WAJIB ----
  { key: 'GEMINI_API_KEY', type: 'string', def: '', secret: true, required: true,
    desc: 'API key Gemini dari Google AI Studio.' },
  { key: 'WHATSAPP_ACCESS_TOKEN', type: 'string', def: '', secret: true, required: true,
    desc: 'Access token WhatsApp Cloud API (sebaiknya System User token permanen).' },
  { key: 'WHATSAPP_VERIFY_TOKEN', type: 'string', def: '', secret: true, required: true,
    desc: 'Teks rahasia buatan Anda sendiri untuk verifikasi webhook (minimal 16 karakter).' },
  { key: 'WHATSAPP_PHONE_NUMBER_ID', type: 'string', def: '', secret: false, required: true,
    desc: 'Phone Number ID dari Meta (bukan nomor telepon).' },
  { key: 'ALLOWED_NUMBERS', type: 'list', def: [], secret: false, required: true,
    desc: 'Nomor yang boleh memakai bot, format 628123456789 dipisah koma.' },

  // ---- KEAMANAN WEBHOOK ----
  { key: 'WEBHOOK_MODE', type: 'string', def: 'proxy', secret: false, oneOf: ['proxy', 'direct'], normalize: 'lower',
    desc: 'proxy = lewat Cloudflare Worker (signature diverifikasi, DIREKOMENDASIKAN); direct = langsung ke Apps Script (TIDAK terverifikasi).' },
  { key: 'PROXY_SHARED_SECRET', type: 'string', def: '', secret: true,
    desc: 'Rahasia bersama antara Cloudflare Worker dan Apps Script (minimal 24 karakter). Wajib jika WEBHOOK_MODE=proxy.' },

  // ---- OPSIONAL: PENGGUNA ----
  { key: 'ADMIN_NUMBERS', type: 'list', def: [], secret: false,
    desc: 'Nomor admin (otomatis dianggap diizinkan). Admin melihat info tambahan di /status.' },
  { key: 'DEFAULT_COUNTRY_CODE', type: 'string', def: '62', secret: false,
    desc: 'Kode negara untuk nomor yang diawali 0 (Indonesia = 62).' },
  { key: 'REPLY_TO_UNREGISTERED', type: 'bool', def: false, secret: false,
    desc: 'Jika true, nomor tidak terdaftar menerima pesan penolakan. Default false (diabaikan diam-diam).' },

  // ---- OPSIONAL: GEMINI ----
  { key: 'GEMINI_MODEL', type: 'string', def: 'gemini-flash-latest', secret: false,
    desc: 'Model Gemini utama. Jalankan checkGeminiModels() untuk melihat model yang tersedia untuk API key Anda.' },
  { key: 'GEMINI_FALLBACK_MODEL', type: 'string', def: 'gemini-flash-lite-latest', secret: false,
    desc: 'Model cadangan jika model utama tidak ditemukan/kena rate limit. Isi none untuk menonaktifkan cadangan.' },
  { key: 'GEMINI_TEMPERATURE', type: 'float', def: 0.7, min: 0, max: 2, secret: false,
    desc: 'Kreativitas jawaban (0-2).' },
  { key: 'GEMINI_MAX_OUTPUT_TOKENS', type: 'int', def: 2048, min: 128, max: 8192, secret: false,
    desc: 'Batas panjang jawaban (token).' },
  { key: 'GEMINI_MAX_RETRIES', type: 'int', def: 2, min: 0, max: 5, secret: false,
    desc: 'Jumlah percobaan ulang untuk error sementara (429/5xx).' },
  { key: 'GEMINI_TIME_BUDGET_MS', type: 'int', def: 40000, min: 5000, max: 240000, secret: false,
    desc: 'Total waktu maksimum (ms) untuk satu permintaan Gemini termasuk percobaan ulang.' },

  // ---- OPSIONAL: WHATSAPP ----
  { key: 'WHATSAPP_GRAPH_VERSION', type: 'string', def: 'v24.0', secret: false,
    desc: 'Versi Graph API Meta. Ganti jika Meta menghentikan versi ini.' },
  { key: 'MAX_MESSAGE_AGE_SECONDS', type: 'int', def: 3600, min: 60, max: 604800, secret: false,
    desc: 'Pesan yang lebih tua dari ini diabaikan (mencegah balasan terlambat saat retry webhook).' },
  { key: 'RATE_LIMIT_PER_MINUTE', type: 'int', def: 10, min: 1, max: 120, secret: false,
    desc: 'Maksimum pesan per pengguna per menit.' },
  { key: 'MAX_INPUT_CHARS', type: 'int', def: 4000, min: 200, max: 20000, secret: false,
    desc: 'Pesan pengguna lebih panjang dari ini dipotong.' },

  // ---- OPSIONAL: PERSONA & MEMORI ----
  { key: 'DEFAULT_PERSONA', type: 'string', def: 'ramah', secret: false,
    desc: 'Persona bawaan: santai, ramah, profesional, singkat, detail, edukatif, atau persona kustom.' },
  { key: 'CUSTOM_PERSONAS_JSON', type: 'string', def: '', secret: false,
    desc: 'JSON array persona tambahan: [{"id":"guru","label":"Guru","description":"...","instruction":"..."}]' },
  { key: 'CONTEXT_MAX_MESSAGES', type: 'int', def: 20, min: 2, max: 50, secret: false,
    desc: 'Jumlah pesan terakhir yang dikirim ke Gemini (bawaan; pengguna dapat mengubah lewat /memory limit).' },
  { key: 'CONTEXT_MAX_CHARS', type: 'int', def: 12000, min: 1000, max: 100000, secret: false,
    desc: 'Batas total karakter riwayat yang dikirim ke Gemini.' },
  { key: 'SUMMARY_TRIGGER_MESSAGES', type: 'int', def: 30, min: 6, max: 200, secret: false,
    desc: 'Ringkasan dibuat saat pesan yang belum diringkas mencapai jumlah ini.' },
  { key: 'SUMMARY_KEEP_RECENT', type: 'int', def: 10, min: 2, max: 50, secret: false,
    desc: 'Jumlah pesan terbaru yang tetap utuh (tidak diringkas).' },
  { key: 'SUMMARY_MAX_CHARS', type: 'int', def: 1500, min: 300, max: 6000, secret: false,
    desc: 'Panjang maksimum ringkasan.' },

  // ---- OPSIONAL: SISTEM ----
  { key: 'SPREADSHEET_ID', type: 'string', def: '', secret: false,
    desc: 'ID Google Sheets database. Diisi OTOMATIS oleh initializeDatabase().' },
  { key: 'TIMEZONE', type: 'string', def: 'Asia/Jakarta', secret: false,
    desc: 'Zona waktu untuk waktu yang dilihat AI dan pengguna.' },
  { key: 'LOG_LEVEL', type: 'string', def: 'INFO', secret: false, oneOf: ['DEBUG', 'INFO', 'WARN', 'ERROR'], normalize: 'upper',
    desc: 'Tingkat detail log di sheet BOT_LOGS.' },
  { key: 'LOG_MAX_ROWS', type: 'int', def: 3000, min: 200, max: 50000, secret: false,
    desc: 'Jumlah baris log yang dipertahankan; yang lama dihapus otomatis.' },

  // ---- OPSIONAL: API UNTUK APLIKASI LAIN (ANDROID, DLL) ----
  { key: 'API_ENABLED', type: 'bool', def: false, secret: false,
    desc: 'Aktifkan endpoint JSON untuk klien non-WhatsApp. Default nonaktif.' },
  { key: 'API_KEY', type: 'string', def: '', secret: true,
    desc: 'Kunci untuk endpoint API (minimal 24 karakter). Wajib jika API_ENABLED=true.' }
];
