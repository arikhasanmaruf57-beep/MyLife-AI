# Keamanan

## Ringkasan jujur

| Kontrol | Status |
|---|---|
| Secret tidak ada di source code | Ya. Semua di Script Properties (Apps Script) dan `wrangler secret` (Cloudflare). Dipindai otomatis oleh `npm test` |
| Verifikasi `X-Hub-Signature-256` | **Hanya jika memakai Cloudflare Worker (`WEBHOOK_MODE=proxy`)**. Apps Script tidak dapat membaca header sehingga tidak dapat memverifikasinya sendiri |
| Mode `direct` (tanpa Worker) | **Tidak terverifikasi.** Hanya untuk uji coba. `/status` admin dan `showConfigStatus` memberi peringatan |
| Allowlist nomor | Ya, dicek sebelum data apa pun disimpan atau AI dipanggil |
| Isolasi data antar pengguna | Ya, semua pembacaan disaring berdasarkan nomor; diuji otomatis |
| Deduplikasi, batas laju, pesan kedaluwarsa | Ya |
| Log | Nomor tersamar, secret disensor otomatis |
| Rumus Sheets (formula injection) | Seluruh sel ditulis sebagai teks |

Sistem ini **tidak** boleh disebut "aman terverifikasi" bila Anda memakai `direct`.

## Model ancaman singkat

1. **Pemalsu webhook** (orang yang menemukan URL Web App): proxy mode menolak POST tanpa `PROXY_SHARED_SECRET`; Worker menolak tanda tangan yang salah. Risiko sisa: jika URL Apps Script dan secret bocor bersamaan.
2. **Nomor tak dikenal mengirim pesan:** diabaikan (default tanpa balasan sehingga bot tidak "terlihat").
3. **Kebocoran secret:** kunci di Script Properties hanya terlihat oleh editor proyek. Jangan membagikan akses editor Apps Script atau Google Sheets. Rotasi bila curiga.
4. **Penyalahgunaan kuota:** `RATE_LIMIT_PER_MINUTE`, allowlist, dan batas token membatasi pemakaian.
5. **Prompt injection:** pesan pengguna dan ringkasan memori diperlakukan sebagai data; system prompt memerintahkan model mengabaikan instruksi yang melanggar aturan. Ini mengurangi, **tidak menghilangkan**, risikonya. Bot v1.0 tidak punya alat berbahaya (tidak mengeksekusi kode, tidak membuka URL, tidak mengirim ke pihak lain).
6. **Data tersimpan:** percakapan ada di Google Sheets Anda sebagai teks biasa. Siapa pun yang punya akses Sheets dapat membacanya.

## Yang harus Anda lakukan

- Pakai `WEBHOOK_MODE=proxy` + Cloudflare Worker untuk pemakaian sungguhan.
- Buat `WHATSAPP_VERIFY_TOKEN`, `PROXY_SHARED_SECRET` (dan `API_KEY` bila dipakai) acak dan panjang.
- Pakai token Meta permanen dari System User dengan izin seminimal mungkin.
- Jangan membagikan Google Sheets database; jangan commit `.clasp.json`, `config\config.local.js`, `wrangler.toml` (sudah di `.gitignore`).
- Beri tahu pengguna yang Anda izinkan bahwa pesannya disimpan dan diproses oleh Google (Gemini). Mereka bisa memakai `/clear`.
- Jika memakai Git: periksa `git status` sebelum commit.

## Jika secret bocor

1. Gemini: buat key baru di AI Studio, ganti `GEMINI_API_KEY`, hapus key lama.
2. Meta token: buat token baru di System User, ganti `WHATSAPP_ACCESS_TOKEN`, cabut yang lama.
3. App Secret: reset di Meta (App settings > Basic), lalu `wrangler secret put META_APP_SECRET`.
4. `PROXY_SHARED_SECRET`: buat baru dan ganti **di dua tempat** (Script Properties dan Worker).
5. Periksa `BOT_LOGS` untuk aktivitas mencurigakan.

## Endpoint API JSON (opsional)

Nonaktif secara bawaan (`API_ENABLED=false`). Jika diaktifkan, butuh `API_KEY` di body (Apps Script tidak bisa membaca header `Authorization`), tetap memakai allowlist, dan sebaiknya hanya dipakai lewat HTTPS dari klien tepercaya. Kunci di dalam aplikasi Android dapat diekstrak; untuk v2.0 rancang autentikasi per-pengguna.

## Batasan Apps Script yang memengaruhi keamanan

- Tidak ada akses header HTTP; tidak ada kode status selain 200 untuk respons; tidak ada pengaturan timeout `UrlFetchApp`.
- Web App berjalan sebagai pemilik skrip dengan akses *Anyone*; semua pemeriksaan harus ada di kode (sudah dilakukan).
