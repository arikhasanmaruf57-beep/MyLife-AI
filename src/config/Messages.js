/**
 * Teks yang dikirim ke pengguna (selain jawaban AI). Ubah di sini jika ingin mengganti kata-kata bot.
 */
var MSG = {
  UNREGISTERED: 'Maaf, nomor ini belum terdaftar untuk memakai MyLife AI.',
  RATE_LIMITED: 'Terlalu banyak pesan dalam waktu singkat. Tunggu sebentar lalu coba lagi ya.',
  UNSUPPORTED: 'Saat ini saya hanya bisa membaca pesan teks. Silakan ketik pertanyaanmu.',
  TRUNCATED_NOTE: '\n\n_(Pesanmu terlalu panjang, hanya bagian awal yang saya baca.)_',
  CUT_NOTE: '\n\n_(Jawaban terpotong karena terlalu panjang. Ketik "lanjut" untuk melanjutkan.)_',
  ERR_GENERIC: 'Maaf, terjadi kesalahan saat memproses pesanmu. Coba lagi sebentar lagi.',
  ERR_RATE_LIMIT: 'Kuota layanan AI sedang penuh. Coba lagi dalam beberapa menit ya.',
  ERR_AUTH: 'Layanan AI belum dikonfigurasi dengan benar. Mohon hubungi admin.',
  ERR_BLOCKED: 'Maaf, saya tidak dapat menjawab permintaan itu. Coba ubah pertanyaannya.',
  ERR_UNAVAILABLE: 'Layanan AI sedang bermasalah. Coba lagi beberapa saat lagi.',
  ERR_BUSY: 'Sistem sedang sibuk. Coba kirim ulang pesanmu sebentar lagi.',
  ERR_DB: 'Database belum siap. Mohon hubungi admin.',
  UNKNOWN_COMMAND: 'Perintah tidak dikenal. Ketik /help untuk melihat daftar perintah.'
};
