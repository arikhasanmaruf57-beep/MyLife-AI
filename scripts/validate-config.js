'use strict';
/**
 * Memeriksa config/config.local.js (salinan pribadi dari config.example.js) SEBELUM nilainya
 * dimasukkan ke Script Properties. Tidak pernah menampilkan nilai secret.
 * Pemakaian: npm run validate-config
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadConstants } = require('./lib/load-constants');

const file = path.join(__dirname, '..', 'config', 'config.local.js');
if (!fs.existsSync(file)) {
  console.log('config/config.local.js belum ada.');
  console.log('Salin config/config.example.js menjadi config/config.local.js, isi nilainya, lalu jalankan perintah ini lagi.');
  console.log('(Anda juga bisa langsung mengisi Script Properties di Apps Script dan menjalankan showConfigStatus().)');
  process.exit(0);
}

const { CONFIG_SPEC } = loadConstants();
const values = require(file);
const errors = [];
const warnings = [];
const isPlaceholder = (v) => /^ISI_|X{4,}/.test(String(v));
const known = new Set(CONFIG_SPEC.map((s) => s.key));

for (const key of Object.keys(values)) {
  if (!known.has(key)) warnings.push(`Kunci tidak dikenal (diabaikan aplikasi): ${key}`);
}
for (const spec of CONFIG_SPEC) {
  const raw = values[spec.key] === undefined ? '' : String(values[spec.key]).trim();
  if (!raw) {
    if (spec.required) errors.push(`${spec.key} wajib diisi.`);
    continue;
  }
  if (isPlaceholder(raw)) { errors.push(`${spec.key} masih berisi nilai contoh.`); continue; }
  if (spec.type === 'int' && !/^-?\d+$/.test(raw)) errors.push(`${spec.key} harus berupa bilangan bulat.`);
  if (spec.type === 'float' && Number.isNaN(Number(raw))) errors.push(`${spec.key} harus berupa angka.`);
  if (spec.type === 'bool' && !/^(true|false|1|0|yes|ya|no|tidak|on|off)$/i.test(raw)) warnings.push(`${spec.key} sebaiknya true atau false.`);
  if (spec.oneOf) {
    const norm = spec.normalize === 'upper' ? raw.toUpperCase() : raw.toLowerCase();
    if (!spec.oneOf.includes(norm)) errors.push(`${spec.key} harus salah satu dari: ${spec.oneOf.join(', ')}.`);
  }
  if (spec.key === 'ALLOWED_NUMBERS' || spec.key === 'ADMIN_NUMBERS') {
    raw.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).forEach((n) => {
      const digits = n.replace(/\D+/g, '');
      if (digits.length < 8 || digits.length > 15) errors.push(`${spec.key}: nomor tidak valid "${n}" (harus 8-15 digit).`);
    });
  }
  if (spec.key === 'WHATSAPP_VERIFY_TOKEN' && raw.length < 16) warnings.push('WHATSAPP_VERIFY_TOKEN sebaiknya minimal 16 karakter.');
  if ((spec.key === 'PROXY_SHARED_SECRET' || spec.key === 'API_KEY') && raw.length < 24) warnings.push(`${spec.key} sebaiknya minimal 24 karakter.`);
  if (spec.key === 'CUSTOM_PERSONAS_JSON') {
    try { if (!Array.isArray(JSON.parse(raw))) errors.push('CUSTOM_PERSONAS_JSON harus berupa array JSON.'); } catch { errors.push('CUSTOM_PERSONAS_JSON bukan JSON yang valid.'); }
  }
}
const mode = String(values.WEBHOOK_MODE || 'proxy').toLowerCase();
if (mode === 'proxy' && !String(values.PROXY_SHARED_SECRET || '').trim()) errors.push('WEBHOOK_MODE=proxy memerlukan PROXY_SHARED_SECRET.');
if (mode === 'direct') warnings.push('WEBHOOK_MODE=direct: signature webhook TIDAK diverifikasi. Hanya untuk uji coba.');

errors.forEach((m) => console.error('ERROR      ' + m));
warnings.forEach((m) => console.warn('PERINGATAN ' + m));
console.log(errors.length ? `\n${errors.length} error. Perbaiki lalu jalankan lagi.` : '\nFormat konfigurasi OK. Masukkan nilainya ke Script Properties di Apps Script.');
process.exit(errors.length ? 1 : 0);
