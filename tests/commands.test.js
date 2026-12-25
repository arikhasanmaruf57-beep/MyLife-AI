'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, geminiOk } = require('./helpers/gas-mock');

const A = '6281111111111';
const ADMIN = '6283333333333';

function ready(extra) {
  const env = createEnv().setupReady(extra);
  env.onFetch(/generativelanguage/, () => geminiOk('jawaban'));
  return env;
}
/** Menjalankan pesan melalui ChatService (jalur yang sama dengan produksi). */
function say(env, text, phone = A, id) {
  env.context.__input = { channel: 'api', userId: phone, messageId: id || 'm' + Math.random().toString(36).slice(2), text };
  return env.json('(function(){ var r = ChatService.handleMessage(__input); return {status:r.status, replies:r.replies}; })()');
}

test('CommandService.isCommand/parse: hanya "/kata" yang dianggap command', () => {
  const env = createEnv();
  const is = (t) => env.run(`CommandService.isCommand(${JSON.stringify(t)})`);
  assert.equal(is('/help'), true);
  assert.equal(is('  /Memory limit 5'), true);
  assert.equal(is('/etc/hosts itu apa?'), false);
  assert.equal(is('halo /help'), false);
  assert.equal(is('/'), false);
  assert.equal(is('/123'), false);
  assert.deepEqual(env.json('CommandService.parse("/Memory   limit  5")'), { name: 'memory', args: ['limit', '5'] });
});

test('Semua command di spesifikasi terdaftar dan punya handler', () => {
  const env = createEnv();
  const names = env.json('Object.keys(CommandService.REGISTRY)');
  for (const c of ['start', 'help', 'reset', 'clear', 'memory', 'status', 'about']) assert.ok(names.includes(c), '/' + c);
  assert.equal(env.run('Object.keys(CommandService.REGISTRY).every(function(k){ return typeof CommandService.REGISTRY[k].handler === "function"; })'), true);
});

test('/start, /help, /about menjawab tanpa memanggil Gemini', () => {
  const env = ready();
  const start = say(env, '/start');
  assert.equal(start.status, 'command');
  assert.match(start.replies[0], /MyLife AI/);
  const help = say(env, '/help').replies[0];
  for (const c of ['/start', '/help', '/reset', '/clear', '/memory', '/status', '/about', '/persona']) assert.ok(help.includes(c), c);
  assert.match(say(env, '/about').replies[0], /v1\.0\.0/);
  assert.equal(env.fetchCalls.length, 0);
});

test('/reset: memulai percakapan baru; tanpa percakapan memberi pesan netral', () => {
  const env = ready();
  assert.match(say(env, '/reset').replies[0], /Belum ada percakapan/);
  say(env, 'halo');
  assert.match(say(env, '/reset').replies[0], /Percakapan baru dimulai/);
  say(env, 'lagi');
  const body = JSON.parse(env.fetchCalls.at(-1).params.payload);
  assert.equal(body.contents.length, 1, 'konteks lama tidak ikut');
});

test('/clear: meminta konfirmasi, lalu menghapus permanen hanya data pengguna itu', () => {
  const env = ready();
  say(env, 'halo dari A');
  say(env, 'halo dari B', '6282222222222');
  const ask = say(env, '/clear').replies[0];
  assert.match(ask, /\/clear ya/);
  assert.ok(env.sheetRows('CHAT_HISTORY').length > 0, 'belum terhapus sebelum konfirmasi');
  const done = say(env, '/clear ya').replies[0];
  assert.match(done, /2 pesan/);
  assert.equal(env.sheetRows('CHAT_HISTORY').filter((r) => r.phone === A).length, 0);
  assert.equal(env.sheetRows('CHAT_HISTORY').filter((r) => r.phone === '6282222222222').length, 2);
  assert.equal(env.sheetRows('CONVERSATIONS').filter((r) => r.phone === A).length, 0);
});

test('/memory: tampilan, on/off, limit, summary, dan validasi', () => {
  const env = ready();
  say(env, 'halo');
  const show = say(env, '/memory').replies[0];
  assert.match(show, /Status: aktif/);
  assert.match(show, /Total pesan percakapan ini: 2/);
  assert.match(say(env, '/memory off').replies[0], /dimatikan/);
  assert.match(say(env, '/memory').replies[0], /Status: nonaktif/);
  assert.match(say(env, '/memory on').replies[0], /diaktifkan/);
  assert.match(say(env, '/memory limit 8').replies[0], /8/);
  assert.equal(env.json(`UserService.getSettings("${A}")`).context_limit, 8);
  assert.match(say(env, '/memory limit 999').replies[0], /Gunakan/);
  assert.match(say(env, '/memory limit abc').replies[0], /Gunakan/);
  assert.match(say(env, '/memory summary').replies[0], /Belum ada ringkasan/);
  assert.match(say(env, '/memory aneh').replies[0], /tidak dikenal/);
});

test('/persona: daftar, ganti, dan nama tidak valid', () => {
  const env = ready();
  const list = say(env, '/persona').replies[0];
  for (const p of ['santai', 'ramah', 'profesional', 'singkat', 'detail', 'edukatif']) assert.ok(list.includes(p), p);
  assert.match(say(env, '/persona edukatif').replies[0], /Edukatif/);
  assert.equal(env.json(`UserService.getSettings("${A}")`).persona, 'edukatif');
  assert.match(say(env, '/persona alien').replies[0], /tidak ada/);
});

test('/status: pengguna biasa tidak melihat info admin; admin melihat detail keamanan', () => {
  const env = ready();
  const user = say(env, '/status').replies[0];
  assert.match(user, /Persona: Ramah/);
  assert.ok(!user.includes('[admin]'));
  assert.ok(!user.includes('gemini-flash-latest'));
  const admin = say(env, '/status', ADMIN).replies[0];
  assert.match(admin, /\[admin\] Database: OK/);
  assert.match(admin, /Mode webhook: proxy \(signature diverifikasi di proxy\)/);
  env.setProps({ WEBHOOK_MODE: 'direct' });
  assert.match(say(env, '/status', ADMIN).replies[0], /TIDAK terverifikasi/);
});

test('Command tidak dikenal tidak diteruskan ke AI; teks biasa berawalan "/" tetap ke AI', () => {
  const env = ready();
  assert.match(say(env, '/hapussemua').replies[0], /Perintah tidak dikenal/);
  assert.equal(env.fetchCalls.length, 0);
  say(env, '/etc/hosts itu apa?');
  assert.equal(env.fetchCalls.length, 1);
});
