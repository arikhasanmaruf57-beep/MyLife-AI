/**
 * CONTOH KONFIGURASI MyLife AI  (file ini AMAN dibagikan: tidak berisi secret asli)
 *
 * FILE INI TIDAK DIMUAT OLEH APLIKASI dan TIDAK ikut di-upload ke Google.
 * Fungsinya hanya sebagai daftar semua pengaturan beserta penjelasannya.
 *
 * CARA PAKAI (opsional, untuk menyiapkan nilai sebelum memasukkannya):
 *   1. Salin file ini menjadi  config/config.local.js   (file itu diabaikan Git, jangan dibagikan).
 *   2. Isi nilainya, lalu jalankan:  npm run validate-config   (memeriksa format, tanpa menampilkan secret).
 *   3. Masukkan setiap nilai ke Apps Script:
 *        Project Settings (ikon roda gigi) > Script Properties > Edit script properties.
 *      Nama properti = nama kunci di bawah ini. Nilai kosong = pakai nilai bawaan.
 *   4. Setelah selesai, hapus config/config.local.js bila tidak diperlukan lagi.
 *
 * JANGAN PERNAH menulis secret di file di dalam folder src/.
 */
module.exports = {
  // API key Gemini dari Google AI Studio. [WAJIB] [RAHASIA]
  GEMINI_API_KEY: "ISI_API_KEY_GEMINI_ANDA",

  // Access token WhatsApp Cloud API (sebaiknya System User token permanen). [WAJIB] [RAHASIA]
  WHATSAPP_ACCESS_TOKEN: "ISI_ACCESS_TOKEN_META_ANDA",

  // Teks rahasia buatan Anda sendiri untuk verifikasi webhook (minimal 16 karakter). [WAJIB] [RAHASIA]
  WHATSAPP_VERIFY_TOKEN: "ISI_TEKS_RAHASIA_BUATAN_ANDA_MIN_16_KARAKTER",

  // Phone Number ID dari Meta (bukan nomor telepon). [WAJIB]
  WHATSAPP_PHONE_NUMBER_ID: "ISI_PHONE_NUMBER_ID",

  // Nomor yang boleh memakai bot, format 628123456789 dipisah koma. [WAJIB]
  ALLOWED_NUMBERS: "62812XXXXXXXX,62813XXXXXXXX",

  // proxy = lewat Cloudflare Worker (signature diverifikasi, DIREKOMENDASIKAN); direct = langsung ke Apps Script (TIDAK terverifikasi).
  // Bawaan: proxy
  WEBHOOK_MODE: "",

  // Rahasia bersama antara Cloudflare Worker dan Apps Script (minimal 24 karakter). Wajib jika WEBHOOK_MODE=proxy. [RAHASIA]
  PROXY_SHARED_SECRET: "ISI_ACAK_MIN_24_KARAKTER",

  // Nomor admin (otomatis dianggap diizinkan). Admin melihat info tambahan di /status.
  // Bawaan: (kosong)
  ADMIN_NUMBERS: "",

  // Kode negara untuk nomor yang diawali 0 (Indonesia = 62).
  // Bawaan: 62
  DEFAULT_COUNTRY_CODE: "",

  // Jika true, nomor tidak terdaftar menerima pesan penolakan. Default false (diabaikan diam-diam).
  // Bawaan: false
  REPLY_TO_UNREGISTERED: "",

  // Model Gemini utama. Jalankan checkGeminiModels() untuk melihat model yang tersedia untuk API key Anda.
  // Bawaan: gemini-flash-latest
  GEMINI_MODEL: "",

  // Model cadangan jika model utama tidak ditemukan/kena rate limit. Isi none untuk menonaktifkan cadangan.
  // Bawaan: gemini-flash-lite-latest
  GEMINI_FALLBACK_MODEL: "",

  // Kreativitas jawaban (0-2).
  // Bawaan: 0.7
  GEMINI_TEMPERATURE: "",

  // Batas panjang jawaban (token).
  // Bawaan: 2048
  GEMINI_MAX_OUTPUT_TOKENS: "",

  // Jumlah percobaan ulang untuk error sementara (429/5xx).
  // Bawaan: 2
  GEMINI_MAX_RETRIES: "",

  // Total waktu maksimum (ms) untuk satu permintaan Gemini termasuk percobaan ulang.
  // Bawaan: 40000
  GEMINI_TIME_BUDGET_MS: "",

  // Versi Graph API Meta. Ganti jika Meta menghentikan versi ini.
  // Bawaan: v24.0
  WHATSAPP_GRAPH_VERSION: "",

  // Pesan yang lebih tua dari ini diabaikan (mencegah balasan terlambat saat retry webhook).
  // Bawaan: 3600
  MAX_MESSAGE_AGE_SECONDS: "",

  // Maksimum pesan per pengguna per menit.
  // Bawaan: 10
  RATE_LIMIT_PER_MINUTE: "",

  // Pesan pengguna lebih panjang dari ini dipotong.
  // Bawaan: 4000
  MAX_INPUT_CHARS: "",

  // Persona bawaan: santai, ramah, profesional, singkat, detail, edukatif, atau persona kustom.
  // Bawaan: ramah
  DEFAULT_PERSONA: "",

  // JSON array persona tambahan: [{"id":"guru","label":"Guru","description":"...","instruction":"..."}]
  CUSTOM_PERSONAS_JSON: "",

  // Jumlah pesan terakhir yang dikirim ke Gemini (bawaan; pengguna dapat mengubah lewat /memory limit).
  // Bawaan: 20
  CONTEXT_MAX_MESSAGES: "",

  // Batas total karakter riwayat yang dikirim ke Gemini.
  // Bawaan: 12000
  CONTEXT_MAX_CHARS: "",

  // Ringkasan dibuat saat pesan yang belum diringkas mencapai jumlah ini.
  // Bawaan: 30
  SUMMARY_TRIGGER_MESSAGES: "",

  // Jumlah pesan terbaru yang tetap utuh (tidak diringkas).
  // Bawaan: 10
  SUMMARY_KEEP_RECENT: "",

  // Panjang maksimum ringkasan.
  // Bawaan: 1500
  SUMMARY_MAX_CHARS: "",

  // ID Google Sheets database. Diisi OTOMATIS oleh initializeDatabase().
  SPREADSHEET_ID: "",

  // Zona waktu untuk waktu yang dilihat AI dan pengguna.
  // Bawaan: Asia/Jakarta
  TIMEZONE: "",

  // Tingkat detail log di sheet BOT_LOGS.
  // Bawaan: INFO
  LOG_LEVEL: "",

  // Jumlah baris log yang dipertahankan; yang lama dihapus otomatis.
  // Bawaan: 3000
  LOG_MAX_ROWS: "",

  // Aktifkan endpoint JSON untuk klien non-WhatsApp. Default nonaktif.
  // Bawaan: false
  API_ENABLED: "",

  // Kunci untuk endpoint API (minimal 24 karakter). Wajib jika API_ENABLED=true. [RAHASIA]
  API_KEY: "",
};
