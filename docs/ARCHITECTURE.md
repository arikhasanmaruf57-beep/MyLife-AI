# Arsitektur

## Prinsip

1. **Logika bisnis terpisah dari WhatsApp.** `ChatService` tidak tahu apa pun tentang WhatsApp. Klien apa pun (WhatsApp, API JSON, kelak Android) memanggil `ChatService.handleMessage()`.
2. **Modul kecil, tanpa file raksasa.** Setiap file satu tanggung jawab.
3. **Cocok dengan Apps Script.** Semua file di `src/` dimuat ke satu scope global; tidak ada `import`/`export`. Modul adalah objek `var` yang **tidak menjalankan kode dari file lain saat dimuat**, jadi urutan file tidak penting (diuji dengan memuat terbalik).
4. **Dapat diuji lokal.** Pengujian menjalankan seluruh `src/` di dalam `vm` Node dengan tiruan Apps Script (`tests/helpers/gas-mock.js`).

## Peta modul

```
src/
  main.js                          titik masuk: doGet, doPost, initializeDatabase, showConfigStatus, ...
  api/ApiRouter.js                 API Layer: rute GET/POST, validasi body, rute JSON opsional
  services/
    whatsapp/WhatsAppAdapter.js    WhatsApp Adapter: parse payload, kirim, verifikasi, autentikasi proxy
    whatsapp/WebhookHandler.js     menghubungkan adapter <-> ChatService
    chat/ChatService.js            INTI: allowlist, dedupe, rate limit, command/AI
    ai/GeminiService.js            Gemini AI Service
    memory/MemoryService.js        Memory Service: riwayat, konteks, ringkasan, reset/clear
    user/UserService.js            User Service: allowlist, pengguna, pengaturan
    database/Database.js           Database Service: Google Sheets, kunci, skema
    dedupe/DedupeService.js        deduplikasi pesan
    logging/LogService.js          Logging Service
  commands/CommandService.js       Command Service (REGISTRY perintah)
  config/
    Constants.js                   APP, SHEETS, SCHEMA, CONFIG_SPEC
    Config.js                      Configuration Service (Script Properties)
    Personas.js                    persona + penyusun system prompt
    Messages.js                    teks bot
  utils/                           Utils, Http (retry/backoff), Errors
cloudflare-worker/worker.mjs       proxy tanda tangan (di luar Apps Script)
```

## Alur satu pesan

```
Meta --POST--> Worker: verifikasi X-Hub-Signature-256 -> balas 200 -> teruskan (?s=secret)
  -> doPost -> ApiRouter.handlePost
     -> WebhookHandler.handleEvent: cek secret proxy, parse payload, cek Phone Number ID
        -> UserService.isAllowed -> WhatsAppAdapter.markRead
        -> ChatService.handleMessage
             allowlist -> kedaluwarsa? -> DedupeService.claim -> UserService.touch (blokir?)
             -> rate limit -> tipe didukung? -> CommandService  ATAU  AI:
                 MemoryService.addMessage(user) -> buildContext -> GeminiService.generate
                 -> MemoryService.addMessage(model) -> format WhatsApp
        -> WhatsAppAdapter.sendText (dipecah bila panjang)
        -> followUp: MemoryService.maybeSummarize (SETELAH balasan terkirim)
  -> Log.flush (sekali per permintaan)
```

## Database

| Sheet | Isi | Kunci |
|---|---|---|
| `USERS` | pengguna yang pernah aktif, role, status (`active`/`blocked`), statistik | `phone` |
| `CHAT_HISTORY` | pesan (`seq` berurutan per percakapan), `message_id` untuk dedupe | `conversation_id`+`seq` |
| `USER_SETTINGS` | persona, memori on/off, batas konteks per pengguna | `phone` |
| `CONVERSATIONS` | percakapan aktif/arsip, ringkasan, `summarized_seq` | `conversation_id` |
| `BOT_LOGS` | log terstruktur (nomor tersamar) | waktu |

Aturan penting: semua sel berformat teks; urutan kolom tetap (didefinisikan di `SCHEMA`); penulisan dilindungi `LockService`; pembacaan selalu disaring berdasarkan `phone`.

### Skala

Google Sheets bukan database berperforma tinggi. Rancangan ini cocok untuk pemakaian pribadi/kecil (puluhan pengguna). Pembacaan riwayat hanya memindai 800 baris terakhir `CHAT_HISTORY`; ringkasan menghapus baris lama untuk menekan ukuran. Untuk penggunaan lebih besar, ganti implementasi `Db` dengan database lain tanpa mengubah layanan di atasnya.

## Titik perluasan

| Versi | Rencana | Cara menyambungkan |
|---|---|---|
| v1.1 | Pengingat, tugas, jadwal, ringkasan aktivitas | Tambah sheet baru di `SCHEMA` + `TaskService`/`ReminderService`; daftarkan command baru di `CommandService.REGISTRY`; pengingat memakai **time-driven trigger** Apps Script dan **template WhatsApp** karena dikirim di luar jendela 24 jam (tambahkan metode di `WhatsAppAdapter`, `sendTemplate` sudah ada) |
| v1.1 | Alat (function calling) untuk AI | Perluas `GeminiService.buildRequest` dengan `tools`; panggil service v1.1 dari sana |
| v2.0 | Aplikasi Android | Endpoint `route: "chat"` di `ApiRouter` sudah memakai `ChatService` yang sama. Tambah autentikasi per-pengguna sebelum dipakai |
| v2.0 | Dashboard, keuangan, kalender | Service baru membaca/menulis sheet baru lewat `Db` |
| v2.0 | Sinkronisasi | Gunakan `updated_at` dan `seq` yang sudah ada sebagai dasar |
| Kapan saja | Persona baru | `CUSTOM_PERSONAS_JSON` atau tambah ke `Personas.BUILTIN` |
| Kapan saja | Channel lain (Telegram dll.) | Buat adapter baru yang memanggil `ChatService.handleMessage` |

## Keputusan desain

- **Mengapa Cloudflare Worker?** Lihat `SECURITY.md`: Apps Script tidak bisa membaca header tanda tangan.
- **Mengapa ringkasan dijalankan setelah balasan?** Agar pengguna tidak menunggu panggilan Gemini kedua.
- **Mengapa `Db.withLock`?** Apps Script menjalankan webhook secara paralel; tanpa kunci, dua pesan bersamaan dapat menomori `seq` yang sama atau menimpa baris.
- **Mengapa nama model "latest" dan model cadangan?** Nama model Gemini berganti; alias dan cadangan mengurangi risiko bot mati karena penghentian model.
- **Mengapa selalu 200?** `ContentService` tidak dapat mengatur status HTTP; penolakan dicatat di log dan isi respons.
