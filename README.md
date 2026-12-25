# MyLife AI v1.0.0

Asisten AI pribadi yang bisa Anda ajak ngobrol langsung lewat **WhatsApp**.
Ditenagai **Google Gemini**, berjalan di **Google Apps Script**, menyimpan data di **Google Sheets**, dan terhubung lewat **WhatsApp Cloud API resmi dari Meta**.

> Panduan ini ditulis untuk **pemula di Windows 11**. Ikuti urutan langkahnya dari atas ke bawah.
> Jika menemui error, buka [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

---

## Daftar isi

1. [Deskripsi](#1-deskripsi)
2. [Fitur](#2-fitur)
3. [Teknologi](#3-teknologi)
4. [Persyaratan sistem](#4-persyaratan-sistem)
5. [Mengekstrak ZIP](#5-mengekstrak-zip)
6. [Membuka proyek di VS Code](#6-membuka-proyek-di-vs-code)
7. [Memasang Node.js](#7-memasang-nodejs)
8. [Memasang Git](#8-memasang-git)
9. [Memasang clasp dan dependency](#9-memasang-clasp-dan-dependency)
10. [Login ke Google Apps Script](#10-login-ke-google-apps-script)
11. [Menghubungkan proyek Apps Script](#11-menghubungkan-proyek-apps-script)
12. [Membuat database Google Sheets](#12-membuat-database-google-sheets)
13. [Mengatur Gemini API](#13-mengatur-gemini-api)
14. [Mengatur Meta WhatsApp Cloud API](#14-mengatur-meta-whatsapp-cloud-api)
15. [Memasang webhook (Cloudflare Worker + Meta)](#15-memasang-webhook)
16. [Deployment](#16-deployment)
17. [Menjalankan pengujian](#17-menjalankan-pengujian)
18. [Cara memakai chatbot](#18-cara-memakai-chatbot)
19. [Memperbaiki error umum](#19-memperbaiki-error-umum)
20. [Batasan yang jujur](#20-batasan-yang-jujur-baca-ini)

---

## 1. Deskripsi

MyLife AI menerima pesan WhatsApp dari nomor-nomor yang Anda izinkan, mengirimkannya (beserta konteks percakapan) ke Gemini, lalu membalas lewat WhatsApp. Percakapan, ringkasan memori, pengaturan, dan log disimpan di Google Sheets milik Anda sendiri.

```
WhatsApp --> Meta --> Cloudflare Worker --> Google Apps Script --> Gemini
 (Anda)              (cek tanda tangan)      (logika + Sheets)       (AI)
                                                    |
                                                    +--> Google Sheets (database)
```

## 2. Fitur

- **Chatbot AI**: menjawab alami dalam Bahasa Indonesia dan English; membantu belajar, kerja, pemrograman, menulis, dan ngobrol santai; mengingat konteks percakapan.
- **Memori**: riwayat per pengguna, ringkasan otomatis untuk percakapan panjang, batas riwayat yang bisa diatur, dan kendali penuh untuk pengguna (`/memory`, `/reset`, `/clear`).
- **Persona** (gaya bicara): santai, ramah, profesional, singkat, detail, edukatif. Bisa ditambah tanpa mengubah kode (lihat [docs/CONFIGURATION.md](docs/CONFIGURATION.md)).
- **Command**: `/start`, `/help`, `/reset`, `/clear`, `/memory`, `/status`, `/about` (+ `/persona`).
- **Multi-user dengan allowlist**: hanya nomor yang Anda daftarkan yang bisa memakai AI; riwayat tiap nomor terpisah.
- **Keamanan & stabilitas**: API key di Script Properties, verifikasi tanda tangan webhook lewat Cloudflare Worker, deduplikasi pesan, batas laju, penanganan rate limit/timeout/error Gemini, log dengan nomor tersamar dan secret tersensor.

## 3. Teknologi

JavaScript • Google Apps Script (V8) • Gemini API • Google Sheets • WhatsApp Cloud API (Meta) • Cloudflare Workers (proxy tanda tangan) • Node.js LTS • VS Code • Git • clasp • ESLint.

## 4. Persyaratan sistem

| Kebutuhan | Keterangan |
|---|---|
| Windows 11 | PowerShell 5.1 bawaan sudah cukup |
| Akun Google | untuk Apps Script & Google Sheets |
| Gemini API Key | dari [Google AI Studio](https://aistudio.google.com/) (Anda sudah punya) |
| Akun Meta Developer + nomor WhatsApp uji | gratis untuk memulai |
| Akun Cloudflare | gratis, untuk proxy webhook (sangat disarankan, lihat bagian 15) |
| Node.js 22 atau lebih baru | dipasang di langkah 7 |
| Koneksi internet | |

> Layanan di atas punya **kuota dan batas gratis yang bisa berubah**. Tidak ada jaminan gratis tanpa batas. Lihat bagian [Batasan yang jujur](#20-batasan-yang-jujur-baca-ini).

## 5. Mengekstrak ZIP

1. Simpan `MyLife-AI-v1.0.0.zip` ke tempat yang mudah, misalnya `Documents`.
2. Klik kanan file ZIP, pilih **Extract All...** (Ekstrak semua), lalu **Extract**.
3. Anda akan mendapat folder **`mylife-ai-v1`**. Pilih lokasi yang **jalurnya tidak terlalu panjang dan tanpa OneDrive bermasalah**, misalnya `C:\Users\NamaAnda\Documents\mylife-ai-v1`.

## 6. Membuka proyek di VS Code

1. Belum punya VS Code? Unduh dari <https://code.visualstudio.com/> lalu pasang (pilih opsi *Add to PATH*), atau biarkan `scripts\setup.ps1` menawarkan pemasangan (langkah 9).
2. Buka VS Code, pilih **File > Open Folder...**, lalu pilih folder `mylife-ai-v1` (yang berisi `package.json`).
3. Klik **Yes, I trust the authors** bila ditanya.
4. Jika muncul saran memasang ekstensi (ESLint, PowerShell, dll.), klik **Install**.
5. Buka terminal bawaan: menu **Terminal > New Terminal** (atau tekan `` Ctrl+` ``). Pastikan jenisnya **PowerShell**. Semua perintah di bawah diketik di terminal ini.

## 7. Memasang Node.js

Node.js dipakai untuk alat pengembangan (pengujian, build, clasp). Dibutuhkan **versi 22 atau lebih baru**.

- **Cara mudah:** jalankan `scripts\setup.ps1` (langkah 9); script akan menawarkan memasangnya lewat `winget`.
- **Cara manual:** unduh versi **LTS** dari <https://nodejs.org>, jalankan installer, klik Next sampai selesai.
- **Tutup dan buka lagi VS Code**, lalu cek:

```powershell
node --version
npm --version
```

Keduanya harus menampilkan nomor versi (Node `v22...` atau lebih tinggi).

## 8. Memasang Git

Git disarankan (untuk menyimpan riwayat perubahan kode), tetapi **tidak wajib** untuk menjalankan proyek.

- Lewat script: `scripts\setup.ps1` menawarkannya.
- Manual: unduh dari <https://git-scm.com/download/win>, pasang dengan pilihan bawaan.
- Cek: `git --version`

## 9. Memasang clasp dan dependency

**clasp** adalah alat resmi Google untuk mengirim kode dari komputer ke Apps Script. Di proyek ini clasp dipasang **di dalam folder proyek** (tidak global), jadi cukup:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1
```

> Opsi `-ExecutionPolicy Bypass` **hanya berlaku untuk perintah ini** dan tidak mengubah pengaturan keamanan Windows Anda. Script ini hanya memeriksa program, menawarkan pemasangan lewat `winget` (selalu minta konfirmasi), menjalankan `npm install`, dan menyalin file contoh konfigurasi.

Jika Node.js/Git/VS Code baru saja dipasang, script akan meminta Anda **menutup dan membuka ulang terminal**, lalu menjalankannya sekali lagi.

Pemasangan manual (tanpa script): `npm install`

Periksa kesiapan kapan saja:

```powershell
npm run doctor
```

## 10. Login ke Google Apps Script

1. Buka <https://script.google.com/home/usersettings> dan **aktifkan "Google Apps Script API"** (ON).
2. Di terminal VS Code:

```powershell
npx clasp login
```

3. Browser terbuka. Pilih akun Google Anda dan klik **Allow**. Tutup tab browser jika sudah muncul pesan berhasil.

## 11. Menghubungkan proyek Apps Script

1. Buka <https://script.google.com> > **New project** (Proyek baru). Beri nama, mis. `MyLife AI`.
2. Di proyek itu, klik ikon **roda gigi (Project Settings)** di kiri. Salin **Script ID**.
3. Di VS Code, salin `.clasp.json.example` menjadi `.clasp.json` (script setup sudah membuatnya) lalu isi:

```json
{
  "scriptId": "PASTE_SCRIPT_ID_DI_SINI",
  "rootDir": "dist"
}
```

4. Kirim kode ke Apps Script:

```powershell
npm run push
```

Perintah ini menjalankan *build* (menyalin `src/` + `appsscript.json` ke folder `dist/`) lalu `clasp push`. Muat ulang halaman Apps Script; Anda akan melihat file-file `main`, `services/...`, dst.

## 12. Membuat database Google Sheets

Anda **tidak perlu membuat Sheets secara manual**. Satu fungsi membuat semuanya:

1. Di editor Apps Script, pilih fungsi **`initializeDatabase`** pada menu dropdown di atas, lalu klik **Run**.
2. Klik **Review permissions**, pilih akun Anda. Jika muncul peringatan *"Google hasn't verified this app"*, itu normal karena ini skrip **buatan Anda sendiri**: klik **Advanced > Go to MyLife AI (unsafe) > Allow**.
3. Buka **Execution log**. Anda akan melihat tautan Google Sheets bernama **MyLife AI Database** berisi 5 sheet: `USERS`, `CHAT_HISTORY`, `USER_SETTINGS`, `CONVERSATIONS`, `BOT_LOGS`.
4. ID spreadsheet otomatis disimpan di Script Properties (`SPREADSHEET_ID`). Aman dijalankan berulang: data tidak ditimpa.

> Spreadsheet ini berisi percakapan pengguna. **Jangan bagikan** ke siapa pun.

## 13. Mengatur Gemini API

Rincian lengkap: [docs/GEMINI_SETUP.md](docs/GEMINI_SETUP.md). Ringkasnya:

1. Di Apps Script: **Project Settings > Script Properties > Edit script properties > Add script property**.
2. Tambahkan `GEMINI_API_KEY` dengan nilai API key Anda. **Jangan kirim API key ke chat/forum/screenshot** dan jangan menulisnya di file kode.
3. Jalankan fungsi **`checkGeminiModels`**: melihat daftar model yang tersedia untuk key Anda. Bila model bawaan (`gemini-flash-latest`) tidak ada di daftar, isi `GEMINI_MODEL` dengan salah satu nama dari daftar.
4. Jalankan **`testGeminiConnection`**: harus mencetak `OK`.

## 14. Mengatur Meta WhatsApp Cloud API

Panduan bergambar-langkah lengkap: [docs/WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md). Ringkasnya:

1. Buat akun di <https://developers.facebook.com/> dan buat **App** bertipe *Business*.
2. Tambahkan produk **WhatsApp**. Meta menyediakan **nomor uji** gratis.
3. Di **WhatsApp > API Setup** catat **Phone Number ID** dan tambahkan nomor HP Anda sebagai penerima uji.
4. Buat **access token permanen** (System User) agar tidak kedaluwarsa dalam 24 jam; token sementara di halaman API Setup hanya untuk percobaan singkat.
5. Catat **App Secret** (App settings > Basic), dipakai Cloudflare Worker untuk memeriksa tanda tangan webhook.
6. Buat **verify token** karangan Anda sendiri (minimal 16 karakter acak).
7. Isi Script Properties: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `ALLOWED_NUMBERS` (nomor Anda, mis. `6281234567890`, dipisah koma bila lebih dari satu), `ADMIN_NUMBERS` (opsional), dan `PROXY_SHARED_SECRET` (teks acak minimal 24 karakter buatan Anda).
8. Jalankan **`showConfigStatus`**. Semua properti wajib harus berstatus terisi dan tidak ada **ERROR**.
9. (Opsional) Jalankan **`sendHelloWorldTemplate`** untuk menguji pengiriman dari bot ke HP Anda.

## 15. Memasang webhook

**Mengapa perlu Cloudflare Worker?** Google Apps Script **tidak dapat membaca header HTTP** pada `doPost`, sehingga header `X-Hub-Signature-256` (tanda tangan yang membuktikan pesan benar-benar dari Meta) **tidak mungkin diverifikasi di Apps Script**. Tanpa proxy, siapa pun yang tahu URL webhook bisa memalsukan pesan. Karena itu proyek ini menyediakan **Cloudflare Worker** (folder `cloudflare-worker/`, paket gratis) yang memeriksa tanda tangan lebih dulu.

Ringkas langkahnya (rincian di [docs/WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md) dan [cloudflare-worker/README.md](cloudflare-worker/README.md)):

1. **Deploy Apps Script sebagai Web App** (bagian 16) dan salin URL berakhiran `/exec`.
2. Buat akun Cloudflare gratis, lalu di terminal:

```powershell
cd cloudflare-worker
copy wrangler.toml.example wrangler.toml
npx wrangler login
npx wrangler secret put META_APP_SECRET
npx wrangler secret put GAS_WEBHOOK_URL
npx wrangler secret put PROXY_SHARED_SECRET
npx wrangler deploy
cd ..
```

   (`PROXY_SHARED_SECRET` harus **sama persis** dengan Script Property di Apps Script.)
3. Salin URL Worker (`https://mylife-ai-proxy.xxxx.workers.dev`).
4. Di Meta: **WhatsApp > Configuration > Webhook > Edit**: *Callback URL* = URL Worker, *Verify token* = isi `WHATSAPP_VERIFY_TOKEN`. Klik **Verify and save**.
5. Pada **Webhook fields**, **Subscribe** ke **`messages`**.

**Mode tanpa Worker (`WEBHOOK_MODE=direct`)** hanya untuk uji coba cepat: webhook Meta diarahkan langsung ke URL Apps Script. Dalam mode ini tanda tangan **tidak diverifikasi**, dan `/status` untuk admin menampilkan peringatan "TIDAK terverifikasi". Jangan dipakai untuk penggunaan sebenarnya.

## 16. Deployment

Rincian: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```powershell
npm run deploy
```

Script `scripts\deploy.ps1` menjalankan pengujian, build, `clasp push`, lalu membuat/memperbarui **Web App**. Deployment pertama menyimpan ID-nya di `.deployment-id` sehingga **URL tidak berubah** pada deploy berikutnya.

Wajib dipastikan (manifest sudah mengaturnya): *Execute as* = **Me**, *Who has access* = **Anyone**. Syarat sekali jalan: `initializeDatabase` sudah dijalankan dan izinnya disetujui (langkah 12).

URL webhook: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`

## 17. Menjalankan pengujian

```powershell
npm test          # 90+ pengujian otomatis (tanpa internet, tanpa akun)
npm run lint      # pemeriksaan gaya/kesalahan kode
npm run check     # lint + test + build sekaligus
```

Pengujian memakai *mock* (tiruan) Google, Meta, dan Gemini. **Yang belum bisa diuji otomatis karena memerlukan akun/kredensial Anda** ada di [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) bagian *Daftar uji manual*. Lulus `npm test` **bukan** bukti integrasi sungguhan sudah berfungsi.

## 18. Cara memakai chatbot

Kirim pesan dari nomor yang ada di `ALLOWED_NUMBERS` ke nomor WhatsApp bot. Cukup ketik seperti biasa.

| Perintah | Fungsi |
|---|---|
| `/start` | Perkenalan |
| `/help` | Daftar perintah |
| `/reset` | Mulai percakapan baru (konteks lama dilupakan) |
| `/clear` | Hapus **permanen** riwayat & ringkasan (minta konfirmasi: `/clear ya`) |
| `/memory` | Lihat status memori. Opsi: `/memory on`, `/memory off`, `/memory limit 20`, `/memory summary` |
| `/persona` | Lihat/ganti gaya bicara, mis. `/persona santai` |
| `/status` | Status bot (admin melihat info tambahan) |
| `/about` | Tentang aplikasi dan privasi |

## 19. Memperbaiki error umum

| Gejala | Penyebab paling umum | Solusi singkat |
|---|---|---|
| Bot tidak membalas sama sekali | Webhook belum terpasang / nomor tidak ada di allowlist | Cek sheet `BOT_LOGS` dan [TROUBLESHOOTING](docs/TROUBLESHOOTING.md) |
| Verifikasi webhook di Meta gagal | Verify token beda / Worker belum deploy | Samakan `WHATSAPP_VERIFY_TOKEN` di Meta dan Script Properties |
| `SPREADSHEET_ID belum diatur` | `initializeDatabase` belum dijalankan | Jalankan fungsi itu |
| `Kuota layanan AI penuh` | Batas gratis Gemini | Tunggu, atau ganti model/aktifkan penagihan |
| `clasp push` gagal | Apps Script API belum aktif / belum login | Langkah 10 |

Daftar lengkap: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## 20. Batasan yang jujur (baca ini)

- **Belum diuji dengan akun sungguhan.** Kode lolos pengujian otomatis dengan tiruan layanan. Koneksi sebenarnya ke Google, Meta, Gemini, dan Cloudflare baru terbukti **setelah Anda menjalankan daftar uji manual**.
- **Tanda tangan webhook** hanya diverifikasi jika Anda memakai Cloudflare Worker (`WEBHOOK_MODE=proxy`). Apps Script sendiri tidak bisa melakukannya.
- **Apps Script tidak bisa mengatur timeout `UrlFetchApp` maupun kode status HTTP respons.** Proyek membatasi total waktu percobaan ulang, dan selalu membalas 200.
- **Kecepatan:** balasan biasanya beberapa detik karena Apps Script + Sheets + Gemini; bukan layanan real-time berkapasitas besar.
- **Kuota:** Gemini, Apps Script, Google Sheets, Cloudflare, dan WhatsApp semuanya punya batas dan kebijakan harga yang bisa berubah. Periksa halaman resmi masing-masing.
- **Jendela layanan 24 jam WhatsApp:** bot hanya **membalas** pesan pengguna, sehingga tidak butuh template. Pesan yang dimulai bot di luar 24 jam wajib memakai template yang disetujui Meta; fitur itu (mis. pengingat) belum ada di v1.0.
- **Hanya pesan teks** yang didukung (gambar, suara, dll. dibalas pemberitahuan).
- **Nama model Gemini** dan **versi Graph API** diisi nilai bawaan yang bisa diganti di Script Properties; periksa dengan `checkGeminiModels` dan dokumentasi Meta.
- **Privasi:** percakapan tersimpan di Google Sheets Anda dan dikirim ke Google (Gemini) untuk diproses. Beri tahu pengguna lain yang Anda izinkan.

Rencana ke depan (arsitektur sudah disiapkan, belum dikerjakan): v1.1 pengingat, tugas, jadwal, ringkasan aktivitas; v2.0 aplikasi Android, dashboard, keuangan, kalender, sinkronisasi. Lihat [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

Lisensi: MIT. Versi 1.0.0, lihat [CHANGELOG.md](CHANGELOG.md).
