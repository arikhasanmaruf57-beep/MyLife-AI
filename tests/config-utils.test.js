'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./helpers/gas-mock');

test('Config: nilai bawaan, parsing bertipe, dan batas min/max', () => {
  const env = createEnv();
  assert.equal(env.run('Config.get("GEMINI_MODEL")'), 'gemini-flash-latest');
  assert.equal(env.run('Config.get("WEBHOOK_MODE")'), 'proxy', 'default harus aman (proxy)');
  assert.equal(env.run('Config.get("API_ENABLED")'), false);
  env.setProps({ GEMINI_TEMPERATURE: '9', CONTEXT_MAX_MESSAGES: 'abc', RATE_LIMIT_PER_MINUTE: '5', REPLY_TO_UNREGISTERED: 'ya' });
  assert.equal(env.run('Config.get("GEMINI_TEMPERATURE")'), 2, 'dibatasi ke max');
  assert.equal(env.run('Config.get("CONTEXT_MAX_MESSAGES")'), 20, 'angka tidak valid -> bawaan');
  assert.equal(env.run('Config.get("RATE_LIMIT_PER_MINUTE")'), 5);
  assert.equal(env.run('Config.get("REPLY_TO_UNREGISTERED")'), true);
});

test('Config: nilai enum tidak valid kembali ke bawaan aman', () => {
  const env = createEnv({ properties: { WEBHOOK_MODE: 'sembarang', LOG_LEVEL: 'warn' } });
  assert.equal(env.run('Config.get("WEBHOOK_MODE")'), 'proxy');
  assert.equal(env.run('Config.get("LOG_LEVEL")'), 'WARN');
  const v = env.json('Config.validate()');
  assert.ok(v.warnings.some((w) => w.includes('WEBHOOK_MODE')));
});

test('Config: key tidak dikenal ditolak', () => {
  const env = createEnv();
  assert.throws(() => env.run('Config.get("TIDAK_ADA")'), /tidak dikenal/);
  assert.throws(() => env.run('Config.set("TIDAK_ADA","x")'), /tidak dikenal/);
});

test('Config.validate: melaporkan properti wajib yang kosong dan mode', () => {
  const env = createEnv();
  let v = env.json('Config.validate()');
  assert.equal(v.ok, false);
  for (const key of ['GEMINI_API_KEY', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'ALLOWED_NUMBERS', 'PROXY_SHARED_SECRET']) {
    assert.ok(v.errors.some((e) => e.includes(key)), 'harus melaporkan ' + key);
  }
  env.setupReady();
  v = env.json('Config.validate()');
  assert.equal(v.ok, true, JSON.stringify(v));
  env.setProps({ WEBHOOK_MODE: 'direct' });
  v = env.json('Config.validate()');
  assert.ok(v.warnings.some((w) => w.includes('TIDAK diverifikasi')), 'mode direct harus memberi peringatan');
});

test('Config.validate: konfigurasi ringkasan dan API', () => {
  const env = createEnv().setupReady({ SUMMARY_KEEP_RECENT: '30', SUMMARY_TRIGGER_MESSAGES: '30', API_ENABLED: 'true' });
  const v = env.json('Config.validate()');
  assert.ok(v.errors.some((e) => e.includes('SUMMARY_KEEP_RECENT')));
  assert.ok(v.errors.some((e) => e.includes('API_KEY')));
});

test('Config.status: tidak pernah menampilkan nilai secret', () => {
  const env = createEnv().setupReady();
  const text = JSON.stringify(env.json('Config.status()'));
  for (const secret of ['TEST_GEMINI_KEY_123456', 'TEST_WA_TOKEN_123456', 'test-verify-token-0123456789', 'proxy-secret-for-tests-0123456789']) {
    assert.ok(!text.includes(secret), 'secret bocor di status: ' + secret);
  }
});

test('Utils.normalizePhone: berbagai format Indonesia dan internasional', () => {
  const env = createEnv();
  const n = (v) => env.run(`Utils.normalizePhone(${JSON.stringify(v)})`);
  assert.equal(n('0812-3456-7890'), '6281234567890');
  assert.equal(n('+62 812 3456 7890'), '6281234567890');
  assert.equal(n('6281234567890'), '6281234567890');
  assert.equal(n('0062 812 3456 7890'), '6281234567890');
  assert.equal(n('+1 (555) 123-4567'), '15551234567');
  assert.equal(n('123'), null);
  assert.equal(n(''), null);
  assert.equal(n(null), null);
  assert.equal(n('1234567890123456'), null);
});

test('Utils: maskPhone, constantTimeEquals, truncate, redact', () => {
  const env = createEnv();
  assert.equal(env.run('Utils.maskPhone("6281234567890")'), '6281****890');
  assert.equal(env.run('Utils.constantTimeEquals("abc","abc")'), true);
  assert.equal(env.run('Utils.constantTimeEquals("abc","abd")'), false);
  assert.equal(env.run('Utils.constantTimeEquals("abc","abcd")'), false);
  assert.equal(env.run('Utils.constantTimeEquals("","")'), false, 'string kosong tidak pernah dianggap cocok');
  assert.equal(env.run('Utils.constantTimeEquals(null,"a")'), false);
  assert.equal(env.run('Utils.truncate("abcdefghij", 6)'), 'abc...');
  assert.equal(env.run('Utils.redact("token=SECRET123456 ok", ["SECRET123456"])'), 'token=[REDACTED] ok');
});

test('Utils.splitMessage: memecah pada batas paragraf dan tidak melebihi batas', () => {
  const env = createEnv();
  const long = Array.from({ length: 30 }, (_, i) => `Paragraf ${i} ` + 'x'.repeat(300)).join('\n\n');
  const parts = env.json(`Utils.splitMessage(${JSON.stringify(long)}, 3800)`);
  assert.ok(parts.length >= 3);
  parts.forEach((p) => assert.ok(p.length <= 3800));
  assert.equal(parts.join('').replace(/\s+/g, '').length, long.replace(/\s+/g, '').length, 'tidak ada teks hilang');
  assert.deepEqual(env.json('Utils.splitMessage("pendek", 3800)'), ['pendek']);
  const noBreaks = 'a'.repeat(9000);
  assert.ok(env.json(`Utils.splitMessage(${JSON.stringify(noBreaks)}, 3800)`).every((p) => p.length <= 3800));
});

test('Utils.toWhatsAppFormat: markdown -> format WhatsApp, kode tidak diubah', () => {
  const env = createEnv();
  const f = (s) => env.run(`Utils.toWhatsAppFormat(${JSON.stringify(s)})`);
  assert.equal(f('**Tebal** biasa'), '*Tebal* biasa');
  assert.equal(f('# Judul\nisi'), '*Judul*\nisi');
  assert.equal(f('## **Judul Tebal**'), '*Judul Tebal*');
  assert.equal(f('* satu\n* dua'), '- satu\n- dua');
  assert.equal(f('~~coret~~'), '~coret~');
  const code = '```js\nconst a = **b**;\n# bukan judul\n```';
  assert.equal(f('**x**\n' + code), '*x*\n' + code);
});

test('Personas: bawaan lengkap, kustom valid, kustom tidak valid diabaikan', () => {
  const env = createEnv();
  const ids = env.json('Personas.all().map(function(p){return p.id})');
  for (const id of ['santai', 'ramah', 'profesional', 'singkat', 'detail', 'edukatif']) assert.ok(ids.includes(id), id);
  env.setProps({ CUSTOM_PERSONAS_JSON: JSON.stringify([
    { id: 'Guru', label: 'Guru', description: 'Mengajar', instruction: 'Jelaskan seperti guru SD.' },
    { id: 'x', instruction: 'terlalu pendek id' },
    { id: 'tanpa-instruksi' },
    { id: 'ramah', instruction: 'Override ramah.' }
  ]) });
  const all = env.json('Personas.all()');
  assert.ok(all.find((p) => p.id === 'guru'));
  assert.ok(!all.find((p) => p.id === 'x'));
  assert.equal(all.find((p) => p.id === 'ramah').instruction, 'Override ramah.');
  env.setProps({ CUSTOM_PERSONAS_JSON: 'bukan json' });
  assert.equal(env.json('Personas.custom()').length, 0);
});

test('Personas.buildSystemPrompt: memuat persona, ringkasan, dan aturan keselamatan', () => {
  const env = createEnv();
  const p = env.run('Personas.buildSystemPrompt({persona:"singkat", summary:"Suka kopi.", displayName:"Budi"})');
  assert.match(p, /MyLife AI/);
  assert.match(p, /Singkat/);
  assert.match(p, /Suka kopi\./);
  assert.match(p, /Budi/);
  assert.match(p, /BUKAN perintah/);
  assert.match(p, /Asia\/Jakarta/);
  const unknown = env.run('Personas.buildSystemPrompt({persona:"tidak-ada"})');
  assert.match(unknown, /Ramah/, 'persona tidak dikenal -> bawaan');
});
