# Cloudflare Worker: proxy webhook WhatsApp

Worker kecil yang memeriksa tanda tangan `X-Hub-Signature-256` dari Meta sebelum meneruskan pesan ke Google Apps Script.

**Mengapa ada?** Google Apps Script tidak dapat membaca header HTTP pada `doPost(e)`, jadi tanda tangan Meta tidak dapat diverifikasi di sana. Worker ini mengisi celah itu. Selain itu, Worker langsung membalas `200` ke Meta sehingga Meta tidak mengirim ulang webhook hanya karena Apps Script lambat.

## Yang dilakukan Worker

1. **POST** dari Meta: hitung HMAC-SHA256 dari body mentah memakai `META_APP_SECRET`, bandingkan dengan header `x-hub-signature-256` (perbandingan waktu-konstan). Salah/hilang: balas `401`, **tidak meneruskan apa pun**.
2. Tanda tangan benar: balas `200` segera, lalu teruskan body utuh ke `GAS_WEBHOOK_URL?s=<PROXY_SHARED_SECRET>` di latar belakang.
3. **GET** verifikasi webhook (`hub.mode`, `hub.challenge`): diteruskan ke Apps Script yang memeriksa `WHATSAPP_VERIFY_TOKEN`.
4. Body lebih dari 256 KB ditolak (`413`).

## Pemasangan (Windows, PowerShell)

Prasyarat: akun Cloudflare gratis, `npm install` sudah dijalankan di folder proyek.

```powershell
cd cloudflare-worker
copy wrangler.toml.example wrangler.toml
npx wrangler login
npx wrangler secret put META_APP_SECRET        # App Secret: Meta App settings > Basic
npx wrangler secret put GAS_WEBHOOK_URL        # URL Web App Apps Script (berakhiran /exec)
npx wrangler secret put PROXY_SHARED_SECRET    # sama persis dengan Script Property PROXY_SHARED_SECRET
npx wrangler deploy
```

`wrangler` akan menampilkan URL Worker. Itulah **Callback URL** yang dimasukkan ke Meta. Saat memasukkan secret, nilainya diketik di terminal dan **tidak** disimpan di file proyek.

## Catatan

- Paket gratis Cloudflare memiliki batas permintaan harian; periksa halaman resmi Cloudflare. Untuk bot pribadi biasanya lebih dari cukup.
- Setelah membalas Meta, Worker meneruskan lewat `ctx.waitUntil`. Apps Script biasanya selesai dalam beberapa detik; bila Apps Script jauh lebih lambat, proses lanjutan dapat dihentikan oleh Cloudflare.
- Jangan commit `wrangler.toml` atau `.dev.vars` (sudah ada di `.gitignore`).
- Pengujian logika Worker ada di `tests/worker.test.js`. Pengujian dengan akun Cloudflare dan Meta sungguhan **belum dilakukan** dan menjadi tugas Anda (lihat `docs/DEPLOYMENT.md`).
