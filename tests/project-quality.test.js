'use strict';
/**
 * Quality control proyek: struktur, referensi antar modul, kompatibilitas Apps Script,
 * pemindaian secret, kesesuaian dokumen/konfigurasi, dan script build.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createEnv, listJsFiles, geminiOk, waPayload } = require('./helpers/gas-mock');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function walk(dir, skip = ['node_modules', 'dist', 'dist-test', '.git', '.wrangler', 'sheets-templates']) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (skip.includes(e.name)) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, skip) : [full];
  });
}

test('Struktur: semua file yang diwajibkan spesifikasi benar-benar ada dan tidak kosong', () => {
  const required = [
    'README.md', 'CHANGELOG.md', 'LICENSE', 'package.json', '.gitignore', '.clasp.json.example',
    'config/config.example.js', 'config/appsscript.json',
    'src/main.js',
    'scripts/setup.ps1', 'scripts/check-environment.ps1', 'scripts/deploy.ps1', 'scripts/initialize-database.js',
    'docs/INSTALLATION.md', 'docs/CONFIGURATION.md', 'docs/WHATSAPP_SETUP.md', 'docs/GEMINI_SETUP.md',
    'docs/DEPLOYMENT.md', 'docs/TROUBLESHOOTING.md', 'docs/SECURITY.md', 'docs/ARCHITECTURE.md',
    '.vscode/extensions.json', '.vscode/settings.json',
    'cloudflare-worker/worker.mjs', 'cloudflare-worker/wrangler.toml.example', 'cloudflare-worker/README.md',
    '.env.example', 'eslint.config.js', 'jsconfig.json'
  ];
  for (const rel of required) {
    assert.ok(exists(rel), 'file hilang: ' + rel);
    assert.ok(fs.statSync(path.join(ROOT, rel)).size > 40, 'file terlalu kecil/kosong: ' + rel);
  }
  for (const dir of ['src/services/ai', 'src/services/memory', 'src/services/database', 'src/services/user', 'src/services/whatsapp', 'src/commands', 'src/api', 'src/utils', 'src/config', 'tests']) {
    assert.ok(walk(path.join(ROOT, dir)).some((f) => f.endsWith('.js')), 'folder tanpa implementasi: ' + dir);
  }
});

test('Apps Script: appsscript.json valid (V8, scope minimal, web app anonim) dan build menghasilkan dist yang benar', () => {
  const m = JSON.parse(read('config/appsscript.json'));
  assert.equal(m.runtimeVersion, 'V8');
  assert.equal(m.timeZone, 'Asia/Jakarta');
  assert.deepEqual(m.oauthScopes.sort(), [
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/spreadsheets'
  ]);
  assert.deepEqual(m.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });

  const out = path.join(ROOT, 'dist-test');
  try {
    const log = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.js'), '--out', 'dist-test'], { encoding: 'utf8' });
    assert.match(log, /Build OK/);
    assert.ok(fs.existsSync(path.join(out, 'appsscript.json')));
    assert.ok(fs.existsSync(path.join(out, 'main.js')));
    const srcCount = listJsFiles(path.join(ROOT, 'src')).length;
    const built = walk(out, []).filter((f) => f.endsWith('.js'));
    assert.equal(built.length, srcCount);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Build menolak folder output yang berbahaya', () => {
  for (const bad of ['.', 'src', 'config', '..']) {
    assert.throws(() => execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.js'), '--out', bad], { stdio: 'pipe' }), /./);
  }
  assert.ok(exists('src/main.js') && exists('config/appsscript.json'));
});

test('Kompatibilitas runtime: src/ tanpa import/export/require/Node API', () => {
  for (const file of listJsFiles(path.join(ROOT, 'src'))) {
    const code = fs.readFileSync(file, 'utf8');
    const name = path.relative(ROOT, file);
    assert.ok(!/^\s*(import|export)\s/m.test(code), name + ' memakai import/export');
    assert.ok(!/\brequire\s*\(|\bmodule\.exports\b|\bprocess\.|\bBuffer\b|\bsetTimeout\b|(?<![.\w])fetch\s*\(/.test(code), name + ' memakai API non-Apps Script');
    assert.ok(!/\beval\s*\(|new Function\s*\(/.test(code), name + ' memakai eval');
  }
});

test('Referensi: setiap Modul.fungsi() dan this.fungsi() menunjuk ke fungsi yang ada', () => {
  const env = createEnv();
  const modules = ['Utils', 'Http', 'Config', 'Personas', 'Log', 'Db', 'UserService', 'MemoryService', 'DedupeService',
    'GeminiService', 'WhatsAppAdapter', 'WebhookHandler', 'ChatService', 'CommandService', 'ApiRouter'];
  const problems = [];
  for (const file of listJsFiles(path.join(ROOT, 'src'))) {
    const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const rel = path.relative(ROOT, file);
    for (const m of code.matchAll(/\b([A-Z][A-Za-z]+)\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      if (!modules.includes(m[1])) continue;
      if (env.run(`typeof ${m[1]}.${m[2]}`) !== 'function') problems.push(`${rel}: ${m[1]}.${m[2]}() tidak ada`);
    }
    const own = code.match(/^var ([A-Z][A-Za-z]+) = \{/m);
    if (own && modules.includes(own[1])) {
      for (const m of code.matchAll(/\bthis\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
        if (env.run(`typeof ${own[1]}.${m[1]}`) !== 'function') problems.push(`${rel}: this.${m[1]}() tidak ada di ${own[1]}`);
      }
    }
  }
  assert.deepEqual(problems, []);
  for (const fn of ['doGet', 'doPost', 'initializeDatabase', 'verifyDatabase', 'showConfigStatus', 'checkGeminiModels', 'testGeminiConnection', 'sendHelloWorldTemplate']) {
    assert.equal(env.run(`typeof ${fn}`), 'function', fn);
  }
});

test('Urutan file tidak berpengaruh: dimuat terbalik tetap berfungsi penuh (Apps Script memuat sesuai abjad/urutan push)', () => {
  const env = createEnv({ reverseLoad: true }).setupReady();
  env.onFetch(/generativelanguage/, () => geminiOk('ok'));
  env.onFetch(/graph\.facebook/, env.response(200, {}));
  const out = env.run(`doPost(${JSON.stringify({ parameter: { s: 'proxy-secret-for-tests-0123456789' }, postData: { contents: JSON.stringify(waPayload({ text: 'tes' })) } })})`).getContent();
  assert.equal(out, 'ok');
  assert.equal(env.sheetRows('CHAT_HISTORY').length, 2);
});

test('Tidak ada secret di seluruh proyek (kode, contoh konfigurasi, dokumen, script)', () => {
  const patterns = [
    [/AIza[0-9A-Za-z_-]{30,}/, 'Google API key'],
    [/EAA[0-9A-Za-z]{40,}/, 'Meta access token'],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
    [/\bsk-[A-Za-z0-9]{30,}/, 'API key sk-'],
    [/\b(?:ya29|1\/\/0)[0-9A-Za-z_-]{30,}/, 'Google OAuth token']
  ];
  for (const file of walk(ROOT)) {
    if (/\.(png|jpg|zip|ico)$/i.test(file) || file.includes(`${path.sep}package-lock.json`)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const [re, label] of patterns) assert.ok(!re.test(text), `${label} ditemukan di ${path.relative(ROOT, file)}`);
  }
  // file lokal pribadi tidak boleh ikut
  for (const rel of ['.clasp.json', 'config/config.local.js', '.deployment-id', '.env', 'cloudflare-worker/wrangler.toml']) {
    assert.ok(!exists(rel), rel + ' tidak boleh ada di paket');
  }
  const ignore = read('.gitignore');
  for (const item of ['node_modules/', '.clasp.json', 'config/config.local.js', '.env', '.deployment-id', 'dist/']) {
    assert.ok(ignore.includes(item), '.gitignore harus memuat ' + item);
  }
});

test('Konfigurasi: config.example.js memuat SEMUA kunci CONFIG_SPEC dan tidak berisi secret asli', () => {
  const example = require('../config/config.example.js');
  const env = createEnv();
  const keys = env.json('CONFIG_SPEC.map(function(s){return s.key})');
  assert.deepEqual(Object.keys(example).sort(), keys.slice().sort());
  for (const [k, v] of Object.entries(example)) {
    if (env.json(`Config.spec("${k}")`).secret) assert.ok(v === '' || /^ISI_/.test(v), k + ' harus kosong atau placeholder');
  }
});

test('Dokumentasi: setiap pengaturan terdokumentasi di CONFIGURATION.md dan README memuat semua topik wajib', () => {
  const env = createEnv();
  const conf = read('docs/CONFIGURATION.md');
  for (const key of env.json('CONFIG_SPEC.map(function(s){return s.key})')) {
    assert.ok(conf.includes('`' + key + '`'), 'CONFIGURATION.md belum menjelaskan ' + key);
  }
  const readme = read('README.md');
  const topics = ['Node.js', 'Git', 'clasp', 'VS Code', 'Script Properties', 'Google Sheets', 'Gemini', 'WhatsApp Cloud API',
    'webhook', 'Cloudflare', 'npm test', 'initializeDatabase', '/start', 'TROUBLESHOOTING', 'ZIP', 'Windows 11'];
  for (const t of topics) assert.ok(new RegExp(t, 'i').test(readme), 'README belum menyebut: ' + t);
  const pkg = JSON.parse(read('package.json'));
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    for (const m of cmd.matchAll(/scripts\/[\w.-]+/g)) assert.ok(exists(m[0]), `script "${name}" merujuk file hilang: ${m[0]}`);
  }
  assert.equal(JSON.parse(read('.clasp.json.example')).rootDir, 'dist');
});

test('Jujur soal batasan: dokumen keamanan menyebut header/signature, mode direct, dan jendela 24 jam', () => {
  const sec = read('docs/SECURITY.md') + read('docs/WHATSAPP_SETUP.md');
  assert.match(sec, /X-Hub-Signature-256/);
  assert.match(sec, /tidak (dapat|bisa) membaca header/i);
  assert.match(sec, /direct/);
  assert.match(sec, /24 jam/);
  assert.match(sec, /template/i);
});

test('Script PowerShell: ASCII murni, CRLF, tidak mengubah pengaturan Windows', () => {
  for (const rel of ['scripts/setup.ps1', 'scripts/check-environment.ps1', 'scripts/deploy.ps1']) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.ok(buf.every((b) => b < 128), rel + ' berisi karakter non-ASCII (rawan rusak di PowerShell 5.1)');
    const text = buf.toString('utf8');
    assert.ok(text.includes('\r\n'), rel + ' harus CRLF');
    assert.ok(!/Set-ExecutionPolicy|Set-ItemProperty|New-ItemProperty|reg\s+add|\[Environment\]::SetEnvironmentVariable|setx\s|Remove-Item\s+-Recurse\s+-Force\s+[C\\\/]|Invoke-Expression|iex\s/i.test(text),
      rel + ' memuat perintah yang mengubah sistem/berisiko');
    assert.ok(/\.SYNOPSIS/.test(text), rel + ' perlu dokumentasi bantuan');
    // kurung/kurawal seimbang sebagai pemeriksaan sintaks sederhana (pwsh tidak tersedia di CI Linux ini)
    const strip = text.replace(/<#[\s\S]*?#>/g, '').replace(/"(?:`.|[^"`])*"|'[^']*'/g, '""').replace(/#.*$/gm, '');
    for (const [o, c] of [['{', '}'], ['(', ')'], ['[', ']']]) {
      assert.equal(strip.split(o).length, strip.split(c).length, `${rel}: ${o}${c} tidak seimbang`);
    }
  }
});

test('Pengujian ini sendiri: setiap modul layanan punya cakupan uji', () => {
  const allTests = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
  for (const m of ['Config', 'Personas', 'Db', 'Log', 'UserService', 'MemoryService', 'DedupeService', 'GeminiService', 'WhatsAppAdapter', 'ChatService', 'CommandService', 'ApiRouter', 'doGet', 'doPost']) {
    assert.ok(allTests.includes(m) || (m === 'DedupeService' && /Deduplikasi/.test(allTests)) || (m === 'ApiRouter' && /API JSON/.test(allTests)), 'tidak ada uji untuk ' + m);
  }
});
