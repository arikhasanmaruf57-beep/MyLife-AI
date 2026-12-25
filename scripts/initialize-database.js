'use strict';
/**
 * Menampilkan skema database MyLife AI (sama persis dengan yang dipakai aplikasi).
 *
 * PENTING: pembuatan Google Sheets yang sebenarnya dilakukan oleh fungsi initializeDatabase()
 * di Apps Script (jalankan dari editor Apps Script), karena memerlukan izin akun Google Anda.
 * Script ini TIDAK menyentuh akun Google.
 *
 * Pemakaian:
 *   npm run db:schema              tampilkan skema
 *   npm run db:csv                 tulis file CSV berisi header saja ke folder sheets-templates/
 *                                  (cadangan manual: import tiap CSV ke sheet dengan nama yang sama)
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadConstants } = require('./lib/load-constants');

const { SCHEMA } = loadConstants();

if (process.argv.includes('--csv')) {
  const dir = path.join(__dirname, '..', 'sheets-templates');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, headers] of Object.entries(SCHEMA)) {
    fs.writeFileSync(path.join(dir, name + '.csv'), headers.join(',') + '\n');
  }
  console.log(`${Object.keys(SCHEMA).length} file CSV ditulis ke ${path.relative(process.cwd(), dir) || dir}`);
} else {
  for (const [name, headers] of Object.entries(SCHEMA)) {
    console.log(`\n${name}\n  ${headers.join(' | ')}`);
  }
  console.log('\nBuat database sebenarnya dengan menjalankan initializeDatabase() di editor Apps Script.');
}
