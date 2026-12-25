'use strict';
/**
 * Build: menyalin src/**.js + config/appsscript.json ke dist/ (folder yang di-push oleh clasp).
 * Juga memeriksa bahwa kode kompatibel dengan Apps Script (tanpa import/export/require) dan manifest valid.
 *
 * Pemakaian:  node scripts/build.js [--out dist]
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const outName = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist';
const OUT = path.resolve(ROOT, outName);

function fail(message) {
  console.error('BUILD GAGAL: ' + message);
  process.exit(1);
}

function listJs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listJs(full) : e.name.endsWith('.js') ? [full] : [];
  });
}

// Keamanan: hanya boleh menghapus folder di dalam proyek, bukan akar proyek / folder lain.
if (!OUT.startsWith(ROOT + path.sep) || OUT === ROOT || OUT === path.join(ROOT, 'src') || OUT === path.join(ROOT, 'config')) {
  fail('folder output tidak aman: ' + OUT);
}

const files = listJs(path.join(ROOT, 'src'));
if (files.length === 0) fail('tidak ada file di src/');

const forbidden = [
  [/^\s*import\s.+from\s/m, 'import ES module'],
  [/^\s*export\s/m, 'export ES module'],
  [/\brequire\s*\(/, 'require()'],
  [/\bmodule\.exports\b/, 'module.exports']
];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const [pattern, label] of forbidden) {
    if (pattern.test(source)) fail(`${path.relative(ROOT, file)} memakai ${label}, yang tidak didukung Apps Script.`);
  }
  if (/AIza[0-9A-Za-z_-]{30,}|EAA[0-9A-Za-z]{60,}/.test(source)) fail(`${path.relative(ROOT, file)} tampak berisi secret.`);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'appsscript.json'), 'utf8'));
} catch (e) {
  fail('config/appsscript.json tidak valid: ' + e.message);
}
if (manifest.runtimeVersion !== 'V8') fail('appsscript.json harus runtimeVersion "V8".');
if (!manifest.webapp || manifest.webapp.access !== 'ANYONE_ANONYMOUS') fail('appsscript.json: webapp.access harus ANYONE_ANONYMOUS agar Meta dapat memanggil webhook.');

fs.rmSync(OUT, { recursive: true, force: true });
for (const file of files) {
  const target = path.join(OUT, path.relative(path.join(ROOT, 'src'), file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(file, target);
}
fs.copyFileSync(path.join(ROOT, 'config', 'appsscript.json'), path.join(OUT, 'appsscript.json'));

console.log(`Build OK: ${files.length} file + appsscript.json -> ${path.relative(ROOT, OUT) || '.'}/`);
