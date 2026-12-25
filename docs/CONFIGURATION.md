# Konfigurasi

Semua pengaturan MyLife AI dibaca dari **Script Properties** Apps Script. Tidak ada secret di kode.

## Cara mengisi

1. Buka proyek di <https://script.google.com>.
2. Klik ikon **roda gigi (Project Settings)** > gulir ke **Script Properties** > **Edit script properties**.
3. **Add script property**: isi *Property* dengan nama di tabel di bawah dan *Value* dengan nilainya. **Save script properties**.
4. Jalankan fungsi **`showConfigStatus`** untuk memeriksa. Fungsi ini tidak pernah menampilkan nilai rahasia.

Perubahan berlaku **langsung** (tidak perlu deploy ulang). Nilai kosong berarti memakai nilai bawaan. Nilai angka di luar rentang dibatasi ke batas terdekat; nilai tidak valid kembali ke bawaan (untuk `WEBHOOK_MODE` bawaannya adalah mode aman `proxy`).

**Mau menyiapkan nilai dulu di komputer?** Salin `config/config.example.js` menjadi `config/config.local.js` (diabaikan Git), isi, lalu `npm run validate-config` untuk memeriksa format tanpa menampilkan secret. File itu **tidak dimuat aplikasi**; Anda tetap memindahkan nilainya ke Script Properties. Hapus berkasnya setelah selesai bila tidak diperlukan.

> Properti **rahasia** (kolom "Rahasia" = Ya): jangan pernah ditempel di chat, screenshot, atau file kode.

## Wajib

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `GEMINI_API_KEY` | string | **Ya** | Ya | (kosong) | API key Gemini dari Google AI Studio. |
| `WHATSAPP_ACCESS_TOKEN` | string | **Ya** | Ya | (kosong) | Access token WhatsApp Cloud API (sebaiknya System User token permanen). |
| `WHATSAPP_VERIFY_TOKEN` | string | **Ya** | Ya | (kosong) | Teks rahasia buatan Anda sendiri untuk verifikasi webhook (minimal 16 karakter). |
| `WHATSAPP_PHONE_NUMBER_ID` | string | **Ya** | Tidak | (kosong) | Phone Number ID dari Meta (bukan nomor telepon). |
| `ALLOWED_NUMBERS` | list | **Ya** | Tidak | (kosong) | Nomor yang boleh memakai bot, format 628123456789 dipisah koma. |

## Keamanan webhook

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `WEBHOOK_MODE` | string (proxy / direct) | Tidak | Tidak | `proxy` | proxy = lewat Cloudflare Worker (signature diverifikasi, DIREKOMENDASIKAN); direct = langsung ke Apps Script (TIDAK terverifikasi). |
| `PROXY_SHARED_SECRET` | string | Tidak | Ya | (kosong) | Rahasia bersama antara Cloudflare Worker dan Apps Script (minimal 24 karakter). Wajib jika WEBHOOK_MODE=proxy. |

## Pengguna

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `ADMIN_NUMBERS` | list | Tidak | Tidak | (kosong) | Nomor admin (otomatis dianggap diizinkan). Admin melihat info tambahan di /status. |
| `DEFAULT_COUNTRY_CODE` | string | Tidak | Tidak | `62` | Kode negara untuk nomor yang diawali 0 (Indonesia = 62). |
| `REPLY_TO_UNREGISTERED` | bool | Tidak | Tidak | `false` | Jika true, nomor tidak terdaftar menerima pesan penolakan. Default false (diabaikan diam-diam). |

## Gemini

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `GEMINI_MODEL` | string | Tidak | Tidak | `gemini-flash-latest` | Model Gemini utama. Jalankan checkGeminiModels() untuk melihat model yang tersedia untuk API key Anda. |
| `GEMINI_FALLBACK_MODEL` | string | Tidak | Tidak | `gemini-flash-lite-latest` | Model cadangan jika model utama tidak ditemukan/kena rate limit. Isi none untuk menonaktifkan cadangan. |
| `GEMINI_TEMPERATURE` | float | Tidak | Tidak | `0.7` | Kreativitas jawaban (0-2). (rentang 0-2) |
| `GEMINI_MAX_OUTPUT_TOKENS` | int | Tidak | Tidak | `2048` | Batas panjang jawaban (token). (rentang 128-8192) |
| `GEMINI_MAX_RETRIES` | int | Tidak | Tidak | `2` | Jumlah percobaan ulang untuk error sementara (429/5xx). (rentang 0-5) |
| `GEMINI_TIME_BUDGET_MS` | int | Tidak | Tidak | `40000` | Total waktu maksimum (ms) untuk satu permintaan Gemini termasuk percobaan ulang. (rentang 5000-240000) |

## WhatsApp & batas pesan

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `WHATSAPP_GRAPH_VERSION` | string | Tidak | Tidak | `v24.0` | Versi Graph API Meta. Ganti jika Meta menghentikan versi ini. |
| `MAX_MESSAGE_AGE_SECONDS` | int | Tidak | Tidak | `3600` | Pesan yang lebih tua dari ini diabaikan (mencegah balasan terlambat saat retry webhook). (rentang 60-604800) |
| `RATE_LIMIT_PER_MINUTE` | int | Tidak | Tidak | `10` | Maksimum pesan per pengguna per menit. (rentang 1-120) |
| `MAX_INPUT_CHARS` | int | Tidak | Tidak | `4000` | Pesan pengguna lebih panjang dari ini dipotong. (rentang 200-20000) |

## Persona & memori

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `DEFAULT_PERSONA` | string | Tidak | Tidak | `ramah` | Persona bawaan: santai, ramah, profesional, singkat, detail, edukatif, atau persona kustom. |
| `CUSTOM_PERSONAS_JSON` | string | Tidak | Tidak | (kosong) | JSON array persona tambahan: [{"id":"guru","label":"Guru","description":"...","instruction":"..."}] |
| `CONTEXT_MAX_MESSAGES` | int | Tidak | Tidak | `20` | Jumlah pesan terakhir yang dikirim ke Gemini (bawaan; pengguna dapat mengubah lewat /memory limit). (rentang 2-50) |
| `CONTEXT_MAX_CHARS` | int | Tidak | Tidak | `12000` | Batas total karakter riwayat yang dikirim ke Gemini. (rentang 1000-100000) |
| `SUMMARY_TRIGGER_MESSAGES` | int | Tidak | Tidak | `30` | Ringkasan dibuat saat pesan yang belum diringkas mencapai jumlah ini. (rentang 6-200) |
| `SUMMARY_KEEP_RECENT` | int | Tidak | Tidak | `10` | Jumlah pesan terbaru yang tetap utuh (tidak diringkas). (rentang 2-50) |
| `SUMMARY_MAX_CHARS` | int | Tidak | Tidak | `1500` | Panjang maksimum ringkasan. (rentang 300-6000) |

## Sistem

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `SPREADSHEET_ID` | string | Tidak | Tidak | (kosong) | ID Google Sheets database. Diisi OTOMATIS oleh initializeDatabase(). |
| `TIMEZONE` | string | Tidak | Tidak | `Asia/Jakarta` | Zona waktu untuk waktu yang dilihat AI dan pengguna. |
| `LOG_LEVEL` | string (DEBUG / INFO / WARN / ERROR) | Tidak | Tidak | `INFO` | Tingkat detail log di sheet BOT_LOGS. |
| `LOG_MAX_ROWS` | int | Tidak | Tidak | `3000` | Jumlah baris log yang dipertahankan; yang lama dihapus otomatis. (rentang 200-50000) |

## API untuk klien lain (opsional)

| Nama | Tipe | Wajib | Rahasia | Bawaan | Keterangan |
|---|---|---|---|---|---|
| `API_ENABLED` | bool | Tidak | Tidak | `false` | Aktifkan endpoint JSON untuk klien non-WhatsApp. Default nonaktif. |
| `API_KEY` | string | Tidak | Ya | (kosong) | Kunci untuk endpoint API (minimal 24 karakter). Wajib jika API_ENABLED=true. |

## Contoh minimal

| Property | Value |
|---|---|
| `GEMINI_API_KEY` | (key dari AI Studio) |
| `WHATSAPP_ACCESS_TOKEN` | (token Meta) |
| `WHATSAPP_VERIFY_TOKEN` | (teks acak buatan Anda, 16+ karakter) |
| `WHATSAPP_PHONE_NUMBER_ID` | (angka dari API Setup) |
| `ALLOWED_NUMBERS` | `6281234567890` |
| `PROXY_SHARED_SECRET` | (teks acak 24+ karakter, sama dengan di Cloudflare Worker) |

`SPREADSHEET_ID` terisi otomatis oleh `initializeDatabase()`.

## Menambah persona tanpa mengubah kode

Isi `CUSTOM_PERSONAS_JSON` dengan array JSON satu baris, contoh:

```json
[{"id":"guru","label":"Guru SD","description":"Menjelaskan sederhana","instruction":"Jelaskan seperti kepada anak kelas 5 SD dengan contoh sehari-hari."}]
```

- `id`: huruf kecil/angka/`-`/`_`, 2-20 karakter. Memakai id bawaan (mis. `ramah`) akan **menimpa** persona bawaan.
- Maksimal 10 persona; `instruction` maksimal 1000 karakter. Entri tidak valid diabaikan (`showConfigStatus` memberi peringatan).
- Pengguna memilihnya dengan `/persona guru`. `DEFAULT_PERSONA` menentukan persona awal.

## Mengelola pengguna

- **Menambah pengguna:** tambahkan nomor ke `ALLOWED_NUMBERS` (format `628...`, tanpa `+`/spasi, dipisah koma). Berlaku langsung.
- **Admin:** nomor di `ADMIN_NUMBERS` otomatis diizinkan dan melihat info tambahan di `/status`.
- **Blokir sementara:** ubah kolom `status` di sheet `USERS` dari `active` menjadi `blocked`.
- **Menghapus pengguna:** hapus nomor dari `ALLOWED_NUMBERS`; pengguna itu bisa menghapus datanya sendiri dengan `/clear` sebelum dihapus, atau hapus barisnya di sheet secara manual.

## Mengganti model Gemini

Ubah `GEMINI_MODEL` (dan `GEMINI_FALLBACK_MODEL`). Jalankan `checkGeminiModels` untuk melihat nama yang valid. Lihat [GEMINI_SETUP.md](GEMINI_SETUP.md).
