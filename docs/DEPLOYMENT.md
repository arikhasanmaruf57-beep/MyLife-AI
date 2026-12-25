# Deployment

## Alur ringkas

```
npm test  ->  npm run build  ->  clasp push  ->  clasp deploy  ->  Web App URL (/exec)
```

Semuanya dijalankan oleh satu perintah: `npm run deploy` (memanggil `scripts\deploy.ps1`).

## Prasyarat (sekali saja)

1. `npm install` sudah dijalankan; `npm test` lolos.
2. **Google Apps Script API aktif** di <https://script.google.com/home/usersettings>.
3. `npx clasp login` sudah berhasil.
4. `.clasp.json` berisi `scriptId` proyek Anda dan `"rootDir": "dist"`.
5. `npm run push` sudah pernah dijalankan, lalu di editor Apps Script fungsi **`initializeDatabase`** dijalankan dan izinnya disetujui. (Izin harus disetujui pemilik skrip sebelum Web App yang berjalan "sebagai saya" dapat dipakai.)
6. Script Properties wajib sudah diisi dan `showConfigStatus` tidak menampilkan ERROR.

## Deploy

```powershell
npm run deploy
```

Opsi (jalankan `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\deploy.ps1 ...`):

| Opsi | Fungsi |
|---|---|
| `-NewDeployment` | Paksa buat deployment baru. **URL berubah**, webhook harus didaftarkan ulang |
| `-SkipTests` | Lewati pengujian (tidak disarankan) |
| `-Description "teks"` | Keterangan versi |

Deployment pertama menyimpan ID di `.deployment-id` (diabaikan Git). Deploy berikutnya **memperbarui deployment yang sama** sehingga URL webhook tetap.

Jika ID tidak terbaca otomatis, jalankan `npx clasp deployments` lalu simpan ID berawalan `AKfyc...` ke `.deployment-id`.

URL webhook: `https://script.google.com/macros/s/<ID>/exec`

### Cara manual lewat browser (alternatif)

Editor Apps Script > **Deploy > New deployment > Web app** > *Execute as:* **Me**, *Who has access:* **Anyone** > Deploy. Untuk memperbarui tanpa mengganti URL: **Deploy > Manage deployments > edit (pensil) > Version: New version**.

## Urutan pemasangan lengkap

1. Deploy Web App (di atas) dan salin URL `/exec`.
2. Deploy Cloudflare Worker dengan URL itu (`cloudflare-worker/README.md`).
3. Daftarkan URL Worker di Meta dan subscribe `messages` (`docs/WHATSAPP_SETUP.md`).
4. Kirim pesan uji dari nomor yang diizinkan.

## Setelah mengubah kode

```powershell
npm run deploy
```

Mengubah **Script Properties** tidak memerlukan deploy ulang. Mengubah **Worker** memerlukan `npx wrangler deploy`.

## Daftar uji manual (membutuhkan akun/kredensial Anda)

Pengujian otomatis memakai tiruan dan **tidak membuktikan** hal-hal berikut. Centang satu per satu setelah deploy:

| # | Uji | Cara | Hasil yang diharapkan |
|---|---|---|---|
| 1 | Izin Apps Script | Jalankan `initializeDatabase` | Sheets "MyLife AI Database" dengan 5 sheet berheader |
| 2 | Konfigurasi | Jalankan `showConfigStatus` | Tidak ada ERROR |
| 3 | Gemini | `checkGeminiModels`, lalu `testGeminiConnection` | Daftar model; mencetak `OK` |
| 4 | Kirim WhatsApp | `sendHelloWorldTemplate` | HP Anda menerima template `hello_world` |
| 5 | Web App publik | Buka `URL/exec?route=health` di browser | `{"ok":true,"name":"MyLife AI","version":"1.0.0"}` |
| 6 | Worker | Buka URL Worker di browser | Teks "MyLife AI proxy aktif" |
| 7 | Verifikasi webhook | Meta > Verify and save | Berhasil (hijau) |
| 8 | Tanda tangan | Kirim POST tanpa `x-hub-signature-256` ke URL Worker (mis. `Invoke-WebRequest -Method Post -Uri <URL> -Body "{}"`) | Ditolak `401` |
| 9 | Rahasia proxy | Buka `URL/exec` dengan POST tanpa `?s=` (mode proxy) | Respons `forbidden`, tidak ada balasan WhatsApp |
| 10 | Pesan nyata | Kirim "halo" dari nomor yang diizinkan | Balasan AI; baris baru di `CHAT_HISTORY` dan `USERS` |
| 11 | Allowlist | Kirim pesan dari nomor yang **tidak** diizinkan | Tidak ada balasan AI; `BOT_LOGS` mencatat `unauthorized` |
| 12 | Command | Kirim `/help`, `/status`, `/memory`, `/persona santai`, `/reset` | Semua menjawab |
| 13 | Duplikat | (otomatis oleh Meta saat retry) cek `BOT_LOGS` untuk `duplicate` | Tidak ada jawaban ganda |
| 14 | Rate limit Gemini | Kirim banyak pesan cepat | Pesan ramah, bukan error teknis |
| 15 | Hapus data | `/clear` lalu `/clear ya` | Baris pengguna hilang dari `CHAT_HISTORY` dan `CONVERSATIONS` |

Hasil kegagalan -> [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Menjalankan di produksi

- Periksa sheet `BOT_LOGS` berkala (level `WARN`/`ERROR`). Baris lama dipangkas otomatis sesuai `LOG_MAX_ROWS`.
- Pantau kuota: Gemini (AI Studio), Apps Script (<https://developers.google.com/apps-script/guides/services/quotas>), Cloudflare, dan biaya WhatsApp (dasbor Meta).
- Cadangkan Google Sheets (File > Make a copy) bila datanya penting.
- Rotasi secret (Gemini key, token Meta, `PROXY_SHARED_SECRET`) secara berkala; mengubah Script Properties berlaku langsung.
