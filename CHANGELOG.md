# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/) dan [Semantic Versioning](https://semver.org/lang/id/).

## [1.0.0] - 2026-12-20

Rilis pertama.

### Ditambahkan
- Chatbot WhatsApp berbasis Gemini (Bahasa Indonesia & English) dengan konteks percakapan.
- Sistem memori: riwayat per pengguna, ringkasan otomatis, batas konteks (jumlah pesan dan karakter), kendali pengguna.
- Enam persona (santai, ramah, profesional, singkat, detail, edukatif) + persona kustom lewat `CUSTOM_PERSONAS_JSON`.
- Command: `/start`, `/help`, `/reset`, `/clear` (dengan konfirmasi), `/memory`, `/status`, `/about`, `/persona`.
- Multi-user dengan allowlist, isolasi data per nomor, pemblokiran lewat kolom `status` di sheet `USERS`.
- Database Google Sheets (`USERS`, `CHAT_HISTORY`, `USER_SETTINGS`, `CONVERSATIONS`, `BOT_LOGS`) dengan `initializeDatabase()` sekali jalan.
- Deduplikasi webhook (cache + cadangan lewat riwayat), batas laju per pengguna, pengabaian pesan kedaluwarsa.
- Penanganan rate limit, timeout/jaringan, error API, dan jawaban terblokir pada Gemini; model cadangan otomatis.
- Cloudflare Worker untuk verifikasi `X-Hub-Signature-256` (Apps Script tidak dapat membaca header).
- Endpoint JSON opsional (nonaktif bawaan) sebagai dasar klien Android di masa depan.
- Script Windows: `setup.ps1`, `check-environment.ps1`, `deploy.ps1`; script Node: `build.js`, `initialize-database.js`, `validate-config.js`.
- Konfigurasi VS Code, ESLint, dan 90+ pengujian otomatis.
- Dokumentasi lengkap berbahasa Indonesia.

### Batasan yang diketahui
- Integrasi sungguhan dengan Google, Meta, Gemini, dan Cloudflare belum diuji pada akun nyata (hanya dengan tiruan).
- Hanya pesan teks; belum ada pengingat, tugas, jadwal (direncanakan v1.1).
