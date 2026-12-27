# MyLife AI Web

Aplikasi web Next.js + Supabase. Folder ini terpisah dari chatbot Apps Script v1.0 yang tetap dipertahankan di root repository.

## Menjalankan lokal

1. Install Node.js 22+.
2. Masuk ke folder web.
3. Jalankan npm install.
4. Salin .env.example menjadi .env.local.
5. Jalankan npm run dev dan buka http://localhost:3000.

PowerShell: Copy-Item .env.example .env.local

## Status

- [x] Next.js App Router + TypeScript foundation
- [x] Responsive app shell dan dashboard awal
- [x] Navigasi halaman modul
- [x] Fondasi schema Supabase dan RLS
- [ ] Supabase Auth dan database live
- [ ] Finance CRUD dan saldo transaksional
- [ ] Calendar, reminders, tasks, goals, notes CRUD
- [ ] Gemini server-side assistant
- [ ] WhatsApp Cloud API signature-validated webhook
- [ ] Automated tests dan deployment

Data pada dashboard saat ini hanya placeholder visual yang ditandai. Belum ada data pengguna yang disimpan.
