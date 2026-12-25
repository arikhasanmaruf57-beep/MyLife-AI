# Pengaturan WhatsApp Cloud API (Meta)

Antarmuka Meta sering berubah letak menunya. Jika tampilan berbeda, cari istilah yang sama (mis. *API Setup*, *Configuration*). Dokumen resmi: <https://developers.facebook.com/docs/whatsapp/cloud-api>

## 1. Akun Meta Developer

1. Buka <https://developers.facebook.com/> dan login dengan akun Facebook.
2. Klik **Get Started**, lengkapi pendaftaran developer (verifikasi email/telepon bila diminta).

## 2. Membuat aplikasi

1. **My Apps > Create App**.
2. Pilih kasus penggunaan/tipe yang mengarah ke **bisnis** (*Business* / *Connect with customers through WhatsApp*).
3. Beri nama (mis. `MyLife AI`), selesaikan pembuatan.

## 3. Mengaktifkan WhatsApp Cloud API

1. Di dashboard aplikasi, tambahkan produk **WhatsApp** (*Set up*).
2. Meta membuat **nomor uji** dan akun WhatsApp Business uji secara gratis.
3. Buka **WhatsApp > API Setup**.

## 4. Mendapatkan Phone Number ID

Di **API Setup**, bagian *Send and receive messages*, ada kolom **Phone number ID** (deretan angka panjang). Itu **bukan** nomor telepon. Isi ke Script Property `WHATSAPP_PHONE_NUMBER_ID`. Di bagian yang sama ada *WhatsApp Business Account ID* (tidak diperlukan aplikasi ini).

Di kolom **To**, tambahkan **nomor HP pribadi Anda** sebagai penerima uji dan masukkan kode verifikasi yang dikirim ke WhatsApp Anda. Nomor uji Meta hanya dapat berkirim ke sejumlah terbatas nomor penerima yang sudah ditambahkan.

## 5. Access token

- Halaman **API Setup** menampilkan *temporary access token* yang **kedaluwarsa dalam sekitar 24 jam**. Cukup untuk percobaan pertama.
- Untuk pemakaian sungguhan buat **token permanen**: **Meta Business Suite / Business Settings > Users > System Users > Add**, beri peran *Admin*, **Assign assets** (pilih aplikasi Anda dengan kontrol penuh), lalu **Generate token** dengan izin **`whatsapp_business_messaging`** dan **`whatsapp_business_management`**, masa berlaku *Never* bila tersedia.
- Isi ke Script Property `WHATSAPP_ACCESS_TOKEN`. Anggap token sebagai kata sandi: jangan dibagikan atau di-screenshot.

## 6. App Secret (untuk verifikasi tanda tangan)

**App settings > Basic > App secret > Show**. Nilai ini hanya dimasukkan ke **Cloudflare Worker** (`wrangler secret put META_APP_SECRET`), **tidak** ke Apps Script.

## 7. Verify token

Karang sendiri teks acak minimal 16 karakter (contoh cara membuat di PowerShell: `-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 32 | % {[char]$_})`). Simpan di Script Property `WHATSAPP_VERIFY_TOKEN`; nilai yang sama nanti dimasukkan ke Meta saat memasang webhook.

## 8. Isi allowlist

Script Property `ALLOWED_NUMBERS`: nomor yang boleh memakai bot, **tanpa `+`, spasi, atau tanda hubung**, dipisah koma. Contoh Indonesia: `6281234567890,6289876543210`. Nomor yang diawali `0` otomatis diubah memakai `DEFAULT_COUNTRY_CODE` (bawaan `62`). `ADMIN_NUMBERS` (opsional) otomatis diizinkan juga.

## 9. Keterbatasan keamanan webhook (PENTING)

Setiap webhook asli dari Meta membawa header **`X-Hub-Signature-256`** (HMAC-SHA256 isi pesan memakai App Secret). Memeriksanya adalah satu-satunya cara membuktikan pesan benar-benar dari Meta.

**Google Apps Script tidak dapat membaca header HTTP** pada `doGet(e)`/`doPost(e)`; objek `e` hanya berisi parameter query dan isi body. Artinya **Apps Script sendiri tidak mungkin memverifikasi tanda tangan itu**. Konsekuensi jika Apps Script langsung dipasang di Meta (`WEBHOOK_MODE=direct`):

- Siapa pun yang mengetahui URL web app dapat mengirim JSON palsu yang meniru pesan WhatsApp.
- Allowlist tetap berlaku, tetapi penyerang yang tahu nomor yang diizinkan bisa memalsukan pesan dari nomor itu.
- Web App Apps Script umumnya menjawab POST dengan pengalihan (302) dan sering lambat karena memproses Gemini; Meta dapat menganggap pengiriman gagal dan mengirim ulang webhook (deduplikasi menahan efeknya, tetapi ini salah satu alasan Worker disarankan).

**Solusi yang disediakan:** Cloudflare Worker (`cloudflare-worker/`) yang memverifikasi tanda tangan dengan benar, lalu meneruskan ke Apps Script bersama rahasia bersama `PROXY_SHARED_SECRET`. Dalam `WEBHOOK_MODE=proxy` (bawaan), Apps Script menolak setiap POST tanpa rahasia itu.

Batas jujur dari rancangan ini: keamanannya bertumpu pada kerahasiaan **URL Worker/Apps Script dan `PROXY_SHARED_SECRET`**. Jika URL Apps Script + secret bocor, pihak lain bisa memanggil Apps Script langsung. Ganti secret bila ada kecurigaan.

## 10. Memasang webhook

1. Deploy Apps Script sebagai Web App (README bagian 16) dan salin URL `/exec`.
2. Deploy Worker (lihat `cloudflare-worker/README.md`) dan salin URL `https://....workers.dev`.
3. Meta: **WhatsApp > Configuration > Webhook > Edit**.
   - **Callback URL:** URL Worker.
   - **Verify token:** isi `WHATSAPP_VERIFY_TOKEN`.
   - Klik **Verify and save**. Alur: Meta memanggil Worker, Worker meneruskan ke Apps Script yang memeriksa verify token dan mengembalikan *challenge*.
4. Pada **Webhook fields**, klik **Subscribe** di baris **`messages`**.
5. Pesan uji: kirim "halo" dari HP Anda (yang ada di `ALLOWED_NUMBERS` dan sudah ditambahkan sebagai penerima uji) ke **nomor uji Meta**.

Tanpa Worker (hanya uji cepat): ubah Script Property `WEBHOOK_MODE` menjadi `direct` dan isi Callback URL dengan URL `/exec` Apps Script. **Kembalikan ke `proxy` sebelum dipakai sungguhan.**

## 11. Mengirim dan menerima pesan

- **Menerima:** Meta mengirim POST webhook; `WebhookHandler` menandai pesan dibaca, memprosesnya, lalu membalas.
- **Mengirim:** `POST https://graph.facebook.com/{versi}/{PHONE_NUMBER_ID}/messages` dengan header `Authorization: Bearer <token>`. Versi Graph API diatur lewat `WHATSAPP_GRAPH_VERSION` (bawaan `v24.0`). **Periksa versi yang masih didukung** di dokumentasi/changelog Meta dan ganti bila perlu.
- Pesan balasan lebih dari ±3800 karakter dipecah otomatis (batas WhatsApp 4096).
- Uji pengiriman dari bot: jalankan `sendHelloWorldTemplate` di editor Apps Script.

## 12. Jendela layanan pelanggan 24 jam dan template

- Setelah pengguna mengirim pesan, Anda boleh membalas **dengan pesan bebas** selama **24 jam**; setiap pesan baru dari pengguna memperpanjangnya.
- Di luar 24 jam, bisnis **hanya boleh memulai percakapan dengan *template message*** yang sudah disetujui Meta (mis. `hello_world` bawaan untuk uji).
- Bot v1.0 **hanya membalas** pesan masuk (selalu dalam jendela), jadi tidak memerlukan template. Fitur pengingat v1.1 yang dikirim bot lebih dulu akan membutuhkannya.
- Jika Meta menolak pengiriman karena jendela habis, log `BOT_LOGS` mencatat `WHATSAPP_ERROR` (umumnya kode `131047`).
- Kebijakan harga dan kategori percakapan WhatsApp **berubah dari waktu ke waktu**; baca halaman harga resmi Meta sebelum memakai untuk banyak pengguna.

## 13. Catatan lain

- **Mode Development vs Live:** selama aplikasi Meta berstatus *Development* dan memakai nomor uji, hanya penerima yang ditambahkan di API Setup yang dapat berkomunikasi. Untuk nomor bisnis sendiri diperlukan verifikasi bisnis dan penambahan nomor di WhatsApp Manager.
- **Pengguna dengan username:** Meta mulai menyediakan identitas pengguna alternatif (BSUID) sehingga bidang nomor `from` pada webhook bisa tidak ada untuk sebagian pengguna. Bot v1.0 mengidentifikasi pengguna lewat nomor telepon; pesan tanpa nomor **diabaikan dan dicatat** di `BOT_LOGS`.
- **Hanya pesan teks** (juga balasan tombol/daftar) yang diproses; media dibalas pemberitahuan.
