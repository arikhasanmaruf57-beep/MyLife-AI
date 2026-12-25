# Pemecahan Masalah

**Langkah pertama untuk hampir semua masalah:** buka Google Sheets database, lihat sheet **`BOT_LOGS`** (baris terbaru di bawah). Kolom `event` dan `message` menjelaskan apa yang terjadi. Di editor Apps Script, menu **Executions** (Eksekusi) menampilkan error mentah.

## Bot tidak membalas

| Cek | Penyebab & solusi |
|---|---|
| `BOT_LOGS` kosong sama sekali | Webhook tidak sampai. Periksa URL di Meta, subscribe `messages`, dan deployment Web App (akses **Anyone**). Tes: buka `URL/exec?route=health` |
| `unauthorized` | Nomor pengirim tidak ada di `ALLOWED_NUMBERS`/`ADMIN_NUMBERS`. Tulis tanpa `+`/spasi: `6281234567890` |
| `auth_failed` ("secret proxy tidak cocok") | `PROXY_SHARED_SECRET` di Apps Script berbeda dengan secret di Worker. Samakan keduanya (`wrangler secret put PROXY_SHARED_SECRET`) |
| `wrong_number` | `WHATSAPP_PHONE_NUMBER_ID` tidak sama dengan nomor yang dipanggil webhook |
| `stale` | Pesan lebih tua dari `MAX_MESSAGE_AGE_SECONDS` (retry lama); abaikan atau naikkan nilainya |
| `duplicate` | Normal: webhook yang dikirim ulang Meta |
| `blocked` | Kolom `status` pengguna di sheet `USERS` bernilai `blocked`; ubah ke `active` |
| `rate_limited` | Melebihi `RATE_LIMIT_PER_MINUTE` |
| `send_failed` | Lihat bagian "WhatsApp menolak" |

## Verifikasi webhook di Meta gagal

- *Verify token* di Meta harus **persis sama** dengan `WHATSAPP_VERIFY_TOKEN` (hati-hati spasi tersembunyi).
- Cloudflare Worker harus sudah ter-deploy dan `GAS_WEBHOOK_URL` benar (URL `/exec`, bukan `/dev`).
- Web App harus **Execute as: Me** dan **Anyone**. Jika baru mengubah akses, buat versi baru (Manage deployments).
- Tes manual: `Invoke-WebRequest "URL_WORKER?hub.mode=subscribe&hub.verify_token=TOKEN&hub.challenge=123"` harus mengembalikan `123`.

## WhatsApp menolak mengirim (`WHATSAPP_ERROR`)

| Kode/gejala | Arti & solusi |
|---|---|
| HTTP 401, kode `190` | Access token kedaluwarsa/salah. Buat token permanen (System User) |
| HTTP 400, kode `131030` | Penerima belum ada di daftar penerima uji (mode development) |
| Kode `131047` | Di luar jendela 24 jam; hanya template yang boleh |
| HTTP 400/404 pada URL | `WHATSAPP_PHONE_NUMBER_ID` salah atau `WHATSAPP_GRAPH_VERSION` sudah tidak didukung; periksa changelog Meta |
| Kode `131056`/pesan "pair rate limit" | Terlalu banyak pesan ke nomor yang sama dalam waktu singkat |

> Kode error Meta di atas berasal dari pengetahuan umum dan bisa berubah; cocokkan dengan dokumentasi resmi Meta bila berbeda.

## Error Gemini

| Pesan ke pengguna | Penyebab |
|---|---|
| "Kuota layanan AI sedang penuh" | 429. Tunggu, kurangi pesan, atau naikkan paket. Bot sudah mencoba model cadangan |
| "Layanan AI belum dikonfigurasi dengan benar" | `GEMINI_API_KEY` kosong/salah (`BOT_LOGS`: `GEMINI_AUTH` atau `CONFIG_MISSING`) |
| "Layanan AI sedang bermasalah" | Model tidak ditemukan, gangguan Google, atau jawaban kosong. Jalankan `checkGeminiModels` dan perbaiki `GEMINI_MODEL` |
| "tidak dapat menjawab permintaan itu" | Diblokir filter keamanan Gemini |
| Jawaban terpotong | Naikkan `GEMINI_MAX_OUTPUT_TOKENS`; pengguna dapat mengetik "lanjut" |

## Database

| Pesan | Solusi |
|---|---|
| "SPREADSHEET_ID belum diatur" / "Database belum siap" | Jalankan `initializeDatabase` |
| `DB_SCHEMA_MISMATCH` | Header sheet diubah manual. Kembalikan urutan/nama kolom sesuai `npm run db:schema`. **Jangan mengubah urutan kolom** |
| `DB_OPEN_FAILED` | `SPREADSHEET_ID` salah atau Sheets dihapus/dipindah. Hapus properti itu lalu jalankan `initializeDatabase` untuk membuat yang baru |
| `LOCK_TIMEOUT` ("sistem sedang sibuk") | Banyak pesan bersamaan; pengguna cukup mengirim ulang |
| Sheets lambat | Kurangi `CONTEXT_MAX_MESSAGES`; `/clear` untuk data lama; pantau batas sel Google Sheets |

## clasp / VS Code / PowerShell

| Masalah | Solusi |
|---|---|
| `running scripts is disabled` | Pakai `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1` (hanya berlaku untuk perintah itu) |
| `node` tidak dikenali setelah memasang | Tutup dan buka lagi VS Code/terminal |
| `clasp push` gagal: "User has not enabled the Apps Script API" | Aktifkan di <https://script.google.com/home/usersettings>, tunggu beberapa menit |
| `clasp` meminta login | `npx clasp login` |
| `scriptId` salah | Salin ulang dari Apps Script > Project Settings |
| `npm install` gagal | Periksa internet/proxy kantor; coba lagi |
| Peringatan "Google hasn't verified this app" | Normal untuk skrip pribadi: Advanced > Go to ... (unsafe) > Allow |
| `npm run deploy` berhenti di "Belum login" | `npx clasp login` |
| `.deployment-id` salah/hilang | `npx clasp deployments`, simpan ID `AKfyc...` ke file itu |

Eksekusi Apps Script tampil di <https://script.google.com/home/executions>.

## Masih gagal?

1. Jalankan `npm run doctor -- -RunTests` dan `showConfigStatus`.
2. Salin baris `BOT_LOGS` yang relevan (nomor sudah tersamar, secret sudah disensor) saat meminta bantuan. **Jangan kirim API key, token, atau App Secret.**
