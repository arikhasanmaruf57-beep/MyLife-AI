'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, geminiOk } = require('./helpers/gas-mock');

const A = '6281111111111';
const B = '6282222222222';

test('UserService: allowlist, admin, normalisasi nomor berawalan 0', () => {
  const env = createEnv().setupReady({ ALLOWED_NUMBERS: '081111111111, +62 822-2222-2222', ADMIN_NUMBERS: '6283333333333' });
  assert.equal(env.run(`UserService.isAllowed("${A}")`), true);
  assert.equal(env.run(`UserService.isAllowed("${B}")`), true);
  assert.equal(env.run('UserService.isAllowed("6283333333333")'), true, 'admin otomatis diizinkan');
  assert.equal(env.run('UserService.isAllowed("6289999999999")'), false);
  assert.equal(env.run('UserService.isAllowed(null)'), false);
  assert.equal(env.run('UserService.isAdmin("6283333333333")'), true);
  assert.equal(env.run(`UserService.isAdmin("${A}")`), false);
});

test('UserService.touch: membuat pengguna lalu menambah hitungan; nama dibersihkan', () => {
  const env = createEnv().setupReady();
  env.run(`UserService.touch("${A}", "Budi\\n<b>Hebat</b>")`);
  env.run(`UserService.touch("${A}", "")`);
  const rows = env.sheetRows('USERS');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].total_messages, '2');
  assert.ok(!rows[0].display_name.includes('\n'));
  assert.equal(rows[0].status, 'active');
  env.run('UserService.touch("6283333333333", "Admin")');
  assert.equal(env.sheetRows('USERS')[1].role, 'admin');
});

test('UserService.settings: bawaan, validasi, dan isolasi antar pengguna', () => {
  const env = createEnv().setupReady();
  assert.deepEqual(env.json(`UserService.getSettings("${A}")`), { persona: 'ramah', memory_enabled: true, context_limit: 20 });
  env.run(`UserService.updateSettings("${A}", {persona:"SANTAI", memory_enabled:false, context_limit:8})`);
  assert.deepEqual(env.json(`UserService.getSettings("${A}")`), { persona: 'santai', memory_enabled: false, context_limit: 8 });
  assert.deepEqual(env.json(`UserService.getSettings("${B}")`), { persona: 'ramah', memory_enabled: true, context_limit: 20 });
  assert.throws(() => env.run(`UserService.updateSettings("${A}", {persona:"alien"})`), /Persona tidak dikenal/);
  assert.throws(() => env.run(`UserService.updateSettings("${A}", {context_limit:1})`), /2 sampai 50/);
  assert.throws(() => env.run(`UserService.updateSettings("${A}", {context_limit:500})`), /2 sampai 50/);
  env.run(`UserService.updateSettings("${A}", {persona:"detail"})`);
  assert.equal(env.sheetRows('USER_SETTINGS').filter((r) => r.phone === A).length, 1, 'upsert, bukan baris ganda');
});

test('MemoryService: pesan tersimpan berurutan dan konteks dibangun dengan benar', () => {
  const env = createEnv().setupReady();
  env.run(`MemoryService.addMessage("${A}", "user", "Halo", "wamid.1")`);
  env.run(`MemoryService.addMessage("${A}", "model", "Hai juga", "")`);
  env.run(`MemoryService.addMessage("${A}", "user", "Siapa kamu?", "wamid.2")`);
  const ctx = env.json(`MemoryService.buildContext("${A}", 20)`);
  assert.deepEqual(ctx.messages, [
    { role: 'user', text: 'Halo' }, { role: 'model', text: 'Hai juga' }, { role: 'user', text: 'Siapa kamu?' }
  ]);
  const seqs = env.sheetRows('CHAT_HISTORY').map((r) => r.seq);
  assert.deepEqual(seqs, ['1', '2', '3']);
  assert.throws(() => env.run(`MemoryService.addMessage("${A}", "admin", "x", "")`), /Role tidak valid/);
});

test('MemoryService: ISOLASI DATA - pengguna tidak pernah melihat riwayat orang lain', () => {
  const env = createEnv().setupReady();
  env.run(`MemoryService.addMessage("${A}", "user", "RAHASIA-A", "a1")`);
  env.run(`MemoryService.addMessage("${B}", "user", "RAHASIA-B", "b1")`);
  env.run(`MemoryService.addMessage("${A}", "model", "balasan-A", "")`);
  const ctxA = JSON.stringify(env.json(`MemoryService.buildContext("${A}", 50)`));
  const ctxB = JSON.stringify(env.json(`MemoryService.buildContext("${B}", 50)`));
  assert.ok(ctxA.includes('RAHASIA-A') && !ctxA.includes('RAHASIA-B'));
  assert.ok(ctxB.includes('RAHASIA-B') && !ctxB.includes('RAHASIA-A') && !ctxB.includes('balasan-A'));
  // clear milik A tidak menyentuh B
  env.run(`MemoryService.clear("${A}")`);
  assert.equal(env.sheetRows('CHAT_HISTORY').filter((r) => r.phone === A).length, 0);
  assert.equal(env.sheetRows('CHAT_HISTORY').filter((r) => r.phone === B).length, 1);
  assert.equal(env.sheetRows('CONVERSATIONS').filter((r) => r.phone === B).length, 1);
  assert.equal(env.json(`MemoryService.getSummary("${A}")`), '');
});

test('MemoryService: batas jumlah pesan dan batas karakter konteks', () => {
  const env = createEnv().setupReady({ CONTEXT_MAX_CHARS: '1000' });
  for (let i = 0; i < 12; i++) {
    env.run(`MemoryService.addMessage("${A}", "${i % 2 === 0 ? 'user' : 'model'}", "pesan-${i}", "")`);
  }
  const limited = env.json(`MemoryService.buildContext("${A}", 4)`);
  assert.deepEqual(limited.messages.map((m) => m.text), ['pesan-8', 'pesan-9', 'pesan-10', 'pesan-11']);
  // pesan pertama harus 'user' sehingga 'pesan-8' (user) -> pesan ke-9 (model) dst; potongan 4 terakhir = 8..11 (mulai user)
  const four = env.json(`MemoryService.buildContext("${A}", 4)`);
  assert.equal(four.messages[0].role, 'user');

  const big = 'x'.repeat(600);
  env.run(`MemoryService.addMessage("${B}", "user", "${big}", "")`);
  env.run(`MemoryService.addMessage("${B}", "model", "${big}", "")`);
  env.run(`MemoryService.addMessage("${B}", "user", "${big}", "")`);
  const budget = env.json(`MemoryService.buildContext("${B}", 50)`);
  assert.ok(budget.messages.reduce((n, m) => n + m.text.length, 0) <= 1300, 'total karakter dibatasi');
  assert.equal(budget.messages[budget.messages.length - 1].role, 'user');
});

test('MemoryService: pesan beruntun dengan role sama digabung (aman untuk Gemini)', () => {
  const env = createEnv().setupReady();
  env.run(`MemoryService.addMessage("${A}", "user", "satu", "")`);
  env.run(`MemoryService.addMessage("${A}", "user", "dua", "")`);
  const ctx = env.json(`MemoryService.buildContext("${A}", 10)`);
  assert.deepEqual(ctx.messages, [{ role: 'user', text: 'satu\ndua' }]);
});

test('MemoryService.reset: konteks lama dilupakan tetapi data tetap; percakapan baru dimulai', () => {
  const env = createEnv().setupReady();
  env.run(`MemoryService.addMessage("${A}", "user", "lama", "")`);
  assert.equal(env.json(`MemoryService.reset("${A}")`).archived, true);
  assert.equal(env.json(`MemoryService.buildContext("${A}", 10)`).messages.length, 0);
  env.run(`MemoryService.addMessage("${A}", "user", "baru", "")`);
  const ctx = env.json(`MemoryService.buildContext("${A}", 10)`);
  assert.deepEqual(ctx.messages, [{ role: 'user', text: 'baru' }]);
  const convs = env.sheetRows('CONVERSATIONS').filter((r) => r.phone === A);
  assert.deepEqual(convs.map((c) => c.status), ['archived', 'active']);
  assert.equal(env.json(`MemoryService.reset("${B}")`).archived, false);
  assert.equal(env.json(`MemoryService.getStats("${A}")`).archivedConversations, 1);
});

test('MemoryService.maybeSummarize: meringkas pesan lama, menyimpan ringkasan, menghapus baris lama', () => {
  const env = createEnv().setupReady({ SUMMARY_TRIGGER_MESSAGES: '8', SUMMARY_KEEP_RECENT: '3' });
  env.onFetch('generateContent', env.response(200, {
    candidates: [{ content: { parts: [{ text: '- Pengguna bernama Budi, suka kopi.' }] }, finishReason: 'STOP' }]
  }));
  for (let i = 0; i < 9; i++) {
    env.run(`MemoryService.addMessage("${A}", "${i % 2 === 0 ? 'user' : 'model'}", "isi-${i}", "")`);
  }
  assert.equal(env.run(`MemoryService.maybeSummarize("${A}")`), true);
  assert.match(env.json(`MemoryService.getSummary("${A}")`), /Budi/);
  const remaining = env.sheetRows('CHAT_HISTORY').map((r) => r.content);
  assert.deepEqual(remaining, ['isi-6', 'isi-7', 'isi-8']);
  const ctx = env.json(`MemoryService.buildContext("${A}", 20)`);
  assert.match(ctx.summary, /Budi/);
  assert.deepEqual(ctx.messages.map((m) => m.text), ['isi-6', 'isi-7', 'isi-8']);
  // pesan berikutnya melanjutkan nomor urut tanpa tabrakan
  env.run(`MemoryService.addMessage("${A}", "user", "isi-9", "")`);
  assert.equal(env.sheetRows('CHAT_HISTORY').pop().seq, '10');
  // prompt ringkasan memuat transkrip, bukan hanya perintah
  const call = env.fetchCallsTo('generateContent')[0];
  assert.match(JSON.parse(call.params.payload).contents[0].parts[0].text, /isi-0/);
});

test('MemoryService.maybeSummarize: tidak dijalankan sebelum ambang, dan gagal dengan aman', () => {
  const env = createEnv().setupReady({ SUMMARY_TRIGGER_MESSAGES: '8', SUMMARY_KEEP_RECENT: '3' });
  for (let i = 0; i < 5; i++) env.run(`MemoryService.addMessage("${A}", "user", "m-${i}", "")`);
  assert.equal(env.run(`MemoryService.maybeSummarize("${A}")`), false);
  assert.equal(env.fetchCalls.length, 0);
  for (let i = 5; i < 10; i++) env.run(`MemoryService.addMessage("${A}", "user", "m-${i}", "")`);
  env.onFetch('generateContent', env.response(500, { error: { message: 'down' } }));
  assert.equal(env.run(`MemoryService.maybeSummarize("${A}")`), false, 'gagal ringkas tidak melempar');
  assert.equal(env.sheetRows('CHAT_HISTORY').length, 10, 'data tidak hilang saat ringkasan gagal');
  assert.ok(geminiOk);
});
