# Instalasi (Windows 11)

Panduan ini melengkapi README. Tujuannya: dari komputer kosong sampai `npm test` lolos.

## 1. Cara tercepat

1. Ekstrak `MyLife-AI-v1.0.0.zip` (klik kanan > **Extract All...**).
2. Buka folder `mylife-ai-v1` di VS Code (**File > Open Folder**).
3. Buka terminal (**Terminal > New Terminal**) dan jalankan:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1
```

Script akan: memeriksa Node.js 22+, Git, VS Code; **menawarkan** memasangnya lewat `winget` (Anda menjawab `y`/`n`); menjalankan `npm install`; menyalin `.clasp.json.example` dan `config\config.example.js` bila belum ada.

**Apa yang TIDAK dilakukan script:** tidak mengubah ExecutionPolicy permanen, registry, variabel lingkungan sistem, firewall, atau pengaturan Windows apa pun. Opsi `-ExecutionPolicy Bypass` hanya berlaku untuk satu perintah itu. Anda boleh membuka `scripts\setup.ps1` dan membaca isinya sebelum menjalankan.

## 2. Jika "running scripts is disabled"

Jangan ubah pengaturan Windows. Pakai bentuk perintah di atas (dengan `-ExecutionPolicy Bypass`), atau jalankan perintahnya satu per satu secara manual:

```powershell
node --version
npm install
npm test
```

## 3. Pemasangan manual

| Program | Unduh | Cek |
|---|---|---|
| Node.js **LTS** (22+) | <https://nodejs.org> | `node --version` |
| Git | <https://git-scm.com/download/win> | `git --version` |
| VS Code | <https://code.visualstudio.com> | `code --version` |

Setelah memasang, **tutup dan buka lagi** VS Code/terminal agar Windows mengenali programnya.

## 4. Memeriksa hasil

```powershell
npm run doctor     # memeriksa semua prasyarat (hanya membaca)
npm test           # pengujian otomatis
npm run lint       # pemeriksaan kode
npm run build      # membuat folder dist/
```

`npm run doctor` akan menandai `[X]` untuk hal yang wajib diperbaiki (mis. belum login clasp, `scriptId` belum diisi) dan `[!]` untuk saran.

## 5. Ekstensi VS Code yang direkomendasikan

Ada di `.vscode\extensions.json`; VS Code akan menawarkannya otomatis: **ESLint**, **PowerShell**, **EditorConfig**, **Code Spell Checker**.

## 6. Menghapus pemasangan

Hapus folder `mylife-ai-v1`. Dependency hanya ada di `node_modules` di dalam folder itu. Proyek Apps Script, Google Sheets, Worker Cloudflare, dan token Meta dihapus secara terpisah dari akun masing-masing.
