'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./helpers/gas-mock');

test('Db.initialize: membuat spreadsheet, 5 sheet berheader, menghapus Sheet1, dan menyimpan SPREADSHEET_ID', () => {
  const env = createEnv();
  const report = env.json('Db.initialize()');
  assert.equal(report.spreadsheetCreated, true);
  assert.deepEqual(report.sheetsCreated.sort(), ['BOT_LOGS', 'CHAT_HISTORY', 'CONVERSATIONS', 'USERS', 'USER_SETTINGS']);
  assert.equal(env.props.get('SPREADSHEET_ID'), report.spreadsheetId);
  const ss = env.spreadsheets.get(report.spreadsheetId);
  assert.deepEqual(ss.getSheets().map((s) => s.name).sort(), ['BOT_LOGS', 'CHAT_HISTORY', 'CONVERSATIONS', 'USERS', 'USER_SETTINGS']);
  const schema = env.json('SCHEMA');
  for (const [name, headers] of Object.entries(schema)) {
    assert.deepEqual(ss.getSheetByName(name).getRange(1, 1, 1, headers.length).getValues()[0], headers);
    assert.equal(ss.getSheetByName(name).frozen, 1);
  }
});

test('Db.initialize: idempoten dan tidak menimpa data yang ada', () => {
  const env = createEnv().setupReady();
  env.run('Db.appendObjects("USERS", [{phone:"6281", display_name:"A", role:"user", status:"active", created_at:"x", last_seen_at:"x", total_messages:1}])');
  const again = env.json('Db.initialize()');
  assert.equal(again.spreadsheetCreated, false);
  assert.equal(again.sheetsCreated.length, 0);
  assert.equal(again.sheetsOk.length, 5);
  assert.equal(env.sheetRows('USERS').length, 1);
});

test('Db.initialize: berhenti jika header tidak cocok (tidak merusak data)', () => {
  const env = createEnv().setupReady();
  const ss = env.spreadsheets.get(env.props.get('SPREADSHEET_ID'));
  ss.getSheetByName('USERS').data[0][0] = 'nomor_salah';
  assert.throws(() => env.run('Db.initialize()'), /Header sheet USERS tidak sesuai/);
  const v = env.json('Db.verify()');
  assert.equal(v.ok, false);
});

test('Db: sebelum inisialisasi memberi error yang jelas', () => {
  const env = createEnv();
  assert.throws(() => env.run('Db.readAll("USERS")'), /initializeDatabase/);
  assert.equal(env.json('Db.verify()').ok, false);
});

test('Db: nomor telepon tetap teks, rumus tidak dieksekusi, dan data bulat', () => {
  const env = createEnv().setupReady();
  env.run('Db.appendObjects("CHAT_HISTORY", [{id:"1", conversation_id:"c", phone:"6281234567890", seq:1, role:"user", content:"=HYPERLINK(\\"http://evil\\")", message_id:"wamid.1", created_at:"t"}])');
  env.run('Db.appendObjects("CHAT_HISTORY", [{id:"2", conversation_id:"c", phone:"6281234567890", seq:2, role:"user", content:"+62 tolong", message_id:"", created_at:"t"}])');
  const rows = env.sheetRows('CHAT_HISTORY');
  assert.equal(rows[0].phone, '6281234567890');
  assert.equal(rows[0].content, '=HYPERLINK("http://evil")', 'harus tersimpan sebagai teks, bukan rumus');
  assert.equal(rows[1].content, '+62 tolong');
  const read = env.json('Db.readAll("CHAT_HISTORY")');
  assert.equal(read[0].phone, '6281234567890');
  assert.equal(typeof read[0].seq, 'string');
});

test('Db: tumbuh melewati batas baris sheet (insertRowsAfter) tanpa error', () => {
  const env = createEnv().setupReady();
  const rows = Array.from({ length: 1100 }, (_, i) => ({ timestamp: 't' + i, level: 'INFO', component: 'c', phone: '', event: 'e', message: 'm' + i, details: '' }));
  env.context.__rows = rows;
  env.run('Db.appendObjects("BOT_LOGS", __rows)');
  assert.equal(env.sheetRows('BOT_LOGS').length, 1100);
});

test('Db: updateRow, deleteRows (rentang terpisah), readTail', () => {
  const env = createEnv().setupReady();
  const objs = Array.from({ length: 10 }, (_, i) => ({ phone: '62' + (1000000 + i), display_name: 'u' + i, role: 'user', status: 'active', created_at: 't', last_seen_at: 't', total_messages: i }));
  env.context.__objs = objs;
  const rowNumbers = env.json('Db.appendObjects("USERS", __objs)');
  assert.deepEqual(rowNumbers, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  env.run('Db.updateRow("USERS", 3, {display_name:"DIUBAH", total_messages:99})');
  assert.equal(env.sheetRows('USERS')[1].display_name, 'DIUBAH');
  assert.equal(env.sheetRows('USERS')[1].total_messages, '99');
  assert.throws(() => env.run('Db.updateRow("USERS", 3, {kolom_gaib:"x"})'), /Kolom tidak dikenal/);
  assert.throws(() => env.run('Db.updateRow("USERS", 1, {display_name:"x"})'), /Nomor baris/);

  const deleted = env.run('Db.deleteRows("USERS", [2, 3, 7, 11])');
  assert.equal(deleted, 4);
  assert.deepEqual(env.sheetRows('USERS').map((r) => r.display_name), ['u2', 'u3', 'u4', 'u6', 'u7', 'u8']);
  assert.deepEqual(env.json('Db.readTail("USERS", 2)').map((r) => r.display_name), ['u7', 'u8']);
});

test('Db.withLock: gagal jelas saat kunci tidak didapat, dan aman bersarang', () => {
  const env = createEnv().setupReady();
  assert.equal(env.run('Db.withLock(function(){ return Db.withLock(function(){ return 7; }); })'), 7);
  env.state.lockFails = true;
  assert.throws(() => env.run('Db.appendObjects("USERS", [{phone:"1"}])'), /kunci database/);
  assert.equal(env.run('Db.tryLock(function(got){ return got; })'), false);
  env.state.lockFails = false;
  assert.equal(env.run('Db.tryLock(function(got){ return got; })'), true);
});

test('Log: menyamarkan nomor, menyensor secret, dan menulis ke BOT_LOGS saat flush', () => {
  const env = createEnv().setupReady();
  env.run('Log.info("test", "evt", "token TEST_GEMINI_KEY_123456 bocor?", {k:"TEST_WA_TOKEN_123456"}, "6281234567890")');
  env.run('Log.debug("test", "hidden", "tidak boleh tercatat pada level INFO")');
  assert.equal(env.sheetRows('BOT_LOGS').length, 0, 'belum ditulis sebelum flush');
  env.run('Log.flush()');
  const rows = env.sheetRows('BOT_LOGS');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, '6281****890');
  assert.ok(!JSON.stringify(rows).includes('TEST_GEMINI_KEY_123456'));
  assert.ok(!JSON.stringify(rows).includes('TEST_WA_TOKEN_123456'));
  assert.match(rows[0].message, /\[REDACTED\]/);
});

test('Log: memangkas log lama dan tidak pernah melempar error', () => {
  const env = createEnv().setupReady({ LOG_MAX_ROWS: '200' });
  const rows = Array.from({ length: 260 }, (_, i) => ({ timestamp: 't' + i, level: 'INFO', component: 'c', phone: '', event: 'e', message: 'm' + i, details: '' }));
  env.context.__rows = rows;
  env.run('Db.appendObjects("BOT_LOGS", __rows)');
  env.run('Log.info("a","b","terakhir"); Log.flush();');
  const after = env.sheetRows('BOT_LOGS');
  assert.equal(after.length, 200);
  assert.equal(after[after.length - 1].message, 'terakhir');
  // logging sebelum database ada tidak boleh melempar
  const bare = createEnv();
  bare.run('Log.error("x","y","tanpa database"); Log.flush();');
});
