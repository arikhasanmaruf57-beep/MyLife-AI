# Pengaturan Gemini API

## 1. API key

Anda sudah punya API key dari [Google AI Studio](https://aistudio.google.com/). Aturan emas:

- **Jangan** menempel key di chat, forum, screenshot, atau file kode.
- Simpan **hanya** di Apps Script: **Project Settings (roda gigi) > Script Properties > Edit script properties > Add script property**:
  - Property: `GEMINI_API_KEY`
  - Value: key Anda
- Jika key pernah bocor, buat key baru di AI Studio, ganti nilainya, lalu hapus key lama.

Aplikasi mengirim key lewat header `x-goog-api-key`, **bukan** di URL, sehingga tidak muncul di log URL. Log aplikasi juga otomatis menyensor nilai secret.

## 2. Memilih model

Model dapat diganti kapan saja tanpa mengubah kode:

| Property | Bawaan | Fungsi |
|---|---|---|
| `GEMINI_MODEL` | `gemini-flash-latest` | Model utama |
| `GEMINI_FALLBACK_MODEL` | `gemini-flash-lite-latest` | Dipakai bila model utama tidak ditemukan, kena rate limit, atau layanan bermasalah. Isi `none` untuk mematikan |

Nama model **berubah dari waktu ke waktu** (model baru terbit, model lama dihentikan). Nilai bawaan memakai nama *alias* "latest" agar tidak cepat usang, tetapi **ketersediaannya tidak bisa saya pastikan untuk akun Anda**. Selalu periksa:

1. Di editor Apps Script jalankan **`checkGeminiModels`**. Fungsi ini menanyakan ke Gemini API model apa saja yang mendukung `generateContent` untuk key Anda, dan mencetaknya di *Execution log*.
2. Jika `GEMINI_MODEL` tidak ada di daftar, isi dengan salah satu nama dari daftar (tanpa awalan `models/` juga boleh).
3. Jalankan **`testGeminiConnection`**: harus mencetak `OK`.

Daftar model dan status penghentiannya: <https://ai.google.dev/gemini-api/docs/models>

## 3. Endpoint

`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (metode POST). Jika Google memindahkan endpoint, ubah satu konstanta `BASE_URL` di `src/services/ai/GeminiService.js`.

## 4. Membatasi biaya dan panjang konteks

| Property | Bawaan | Efek |
|---|---|---|
| `GEMINI_MAX_OUTPUT_TOKENS` | 2048 | Batas panjang jawaban |
| `CONTEXT_MAX_MESSAGES` | 20 | Jumlah pesan terakhir yang dikirim (pengguna bisa mengubah dengan `/memory limit`) |
| `CONTEXT_MAX_CHARS` | 12000 | Batas total karakter riwayat |
| `MAX_INPUT_CHARS` | 4000 | Pesan pengguna lebih panjang dipotong |
| `SUMMARY_TRIGGER_MESSAGES` / `SUMMARY_KEEP_RECENT` | 30 / 10 | Percakapan panjang diringkas supaya konteks tetap kecil |
| `RATE_LIMIT_PER_MINUTE` | 10 | Batas pesan per pengguna per menit |

## 5. Rate limit, timeout, dan error

- **429 (kuota/rate limit):** dicoba ulang dengan jeda bertahap (menghormati `Retry-After` hingga 10 detik), lalu pindah ke model cadangan. Jika tetap gagal, pengguna menerima pesan "kuota penuh" dan admin melihat detail di `BOT_LOGS`.
- **5xx / jaringan:** dicoba ulang, lalu model cadangan.
- **Key salah (400/401/403):** tidak dicoba ulang; pengguna melihat "belum dikonfigurasi dengan benar".
- **Jawaban diblokir filter keamanan:** pengguna diminta mengubah pertanyaan.
- **Timeout:** Apps Script **tidak menyediakan pengaturan timeout** untuk `UrlFetchApp`. Aplikasi membatasi *total* waktu percobaan ulang lewat `GEMINI_TIME_BUDGET_MS` (bawaan 40 detik); satu permintaan tunggal tetap tunduk pada timeout internal Google.

## 6. Kuota gratis

Paket gratis Gemini memiliki batas permintaan per menit/hari yang **berbeda untuk tiap model dan dapat berubah**. Tidak ada jaminan gratis tanpa batas. Lihat <https://ai.google.dev/gemini-api/docs/rate-limits> dan pantau penggunaan di AI Studio. Kebijakan penggunaan data pada paket gratis juga berbeda dari paket berbayar: baca ketentuannya sebelum memakai untuk data sensitif.

## 7. Privasi

Isi percakapan (dan ringkasan memori) dikirim ke Google untuk diproses. Jangan mengetik kata sandi, nomor kartu, atau data rahasia lain ke bot. Ringkasan otomatis diinstruksikan untuk tidak menyimpan data sensitif, tetapi itu **bukan jaminan**.
