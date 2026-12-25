'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, geminiOk, waPayload } = require('./helpers/gas-mock');

const GEMINI = /generativelanguage\.googleapis\.com/;
const GRAPH = /graph\.facebook\.com/;
const SECRET = 'proxy-secret-for-tests-0123456789';
const A = '6281111111111';

/** Env siap pakai dengan mock Gemini dan WhatsApp yang mencatat pesan keluar. */
function ready(extra = {}, geminiText = 'Halo, ini jawaban AI.') {
  const env = createEnv().setupReady(extra);
  env.onFetch(GEMINI, () => geminiOk(geminiText));
  env.onFetch(GRAPH, env.response(200, { messages: [{ id: 'wamid.OUT' }] }));
  return env;
}
const post = (env, payload, param = { s: SECRET }) =>
  env.run(`doPost(${JSON.stringify({ parameter: param, postData: { contents: JSON.stringify(payload) } })})`).getContent();
const sentTexts = (env) => env.fetchCallsTo(GRAPH)
  .map((c) => JSON.parse(c.params.payload)).filter((b) => b.type === 'text').map((b) => ({ to: b.to, body: b.text.body }));

test('E2E: pesan WhatsApp -> Gemini -> balasan terkirim, riwayat & pengguna tersimpan', () => {
  const env = ready();
  assert.equal(post(env, waPayload({ text: 'Apa kabar?', name: 'Budi' })), 'ok');
  assert.deepEqual(sentTexts(env), [{ to: A, body: 'Halo, ini jawaban AI.' }]);
  assert.ok(env.fetchCallsTo(GRAPH).some((c) => JSON.parse(c.params.payload).status === 'read'), 'pesan ditandai dibaca');
  const history = env.sheetRows('CHAT_HISTORY');
  assert.deepEqual(history.map((r) => [r.role, r.content, r.message_id]), [['user', 'Apa kabar?', 'wamid.TEST1'], ['model', 'Halo, ini jawaban AI.', '']]);
  assert.equal(env.sheetRows('USERS')[0].display_name, 'Budi');
  const body = JSON.parse(env.fetchCallsTo(GEMINI)[0].params.payload);
  assert.equal(body.contents.at(-1).parts[0].text, 'Apa kabar?');
  assert.match(body.systemInstruction.parts[0].text, /MyLife AI/);
});

test('E2E: konteks percakapan sebelumnya ikut dikirim ke Gemini pada pesan berikutnya', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.1', text: 'Namaku Budi' }));
  post(env, waPayload({ id: 'wamid.2', text: 'Siapa namaku?' }));
  const second = JSON.parse(env.fetchCallsTo(GEMINI)[1].params.payload);
  assert.deepEqual(second.contents.map((c) => c.parts[0].text), ['Namaku Budi', 'Halo, ini jawaban AI.', 'Siapa namaku?']);
  assert.deepEqual(second.contents.map((c) => c.role), ['user', 'model', 'user']);
});

test('Deduplikasi: webhook yang sama dikirim dua kali hanya diproses sekali', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.DUP', text: 'Satu' }));
  post(env, waPayload({ id: 'wamid.DUP', text: 'Satu' }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 1);
  assert.equal(sentTexts(env).length, 1);
  assert.equal(env.sheetRows('CHAT_HISTORY').filter((r) => r.role === 'user').length, 1);
});

test('Deduplikasi: tetap bekerja walau cache hilang (cadangan lewat CHAT_HISTORY)', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.DUP2', text: 'Satu' }));
  env.cacheStore.clear();
  post(env, waPayload({ id: 'wamid.DUP2', text: 'Satu' }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 1);
});

test('Keamanan: nomor tidak terdaftar tidak memicu AI, tidak menyimpan data, dan (default) tidak dibalas', () => {
  const env = ready();
  assert.equal(post(env, waPayload({ from: '6289999999999', text: 'Halo' })), 'ok');
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
  assert.equal(env.fetchCallsTo(GRAPH).length, 0, 'tidak membalas dan tidak menandai dibaca');
  assert.equal(env.sheetRows('CHAT_HISTORY').length, 0);
  assert.equal(env.sheetRows('USERS').length, 0);
  const logs = env.sheetRows('BOT_LOGS');
  assert.ok(logs.some((l) => l.event === 'unauthorized'));
  assert.ok(!JSON.stringify(logs).includes('6289999999999'), 'nomor penuh tidak boleh ada di log');
});

test('Keamanan: REPLY_TO_UNREGISTERED=true mengirim penolakan sopan tanpa memanggil AI', () => {
  const env = ready({ REPLY_TO_UNREGISTERED: 'true' });
  post(env, waPayload({ from: '6289999999999', text: 'Halo' }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
  assert.match(sentTexts(env)[0].body, /belum terdaftar/);
});

test('Keamanan: mode proxy menolak permintaan tanpa/bersalah secret (tidak ada efek samping)', () => {
  const env = ready();
  assert.equal(post(env, waPayload({ text: 'Halo' }), {}), 'forbidden');
  assert.equal(post(env, waPayload({ text: 'Halo' }), { s: 'tebakan' }), 'forbidden');
  assert.equal(env.fetchCalls.length, 0);
  assert.equal(env.sheetRows('CHAT_HISTORY').length, 0);
  assert.ok(env.sheetRows('BOT_LOGS').some((l) => l.event === 'auth_failed'));
});

test('Keamanan: mode direct menerima tanpa secret tetapi tetap memakai allowlist', () => {
  const env = ready({ WEBHOOK_MODE: 'direct' });
  assert.equal(post(env, waPayload({ text: 'Halo' }), {}), 'ok');
  assert.equal(sentTexts(env).length, 1);
  assert.equal(post(env, waPayload({ from: '6289999999999', id: 'wamid.X', text: 'Halo' }), {}), 'ok');
  assert.equal(sentTexts(env).length, 1, 'nomor asing tetap ditolak');
});

test('Webhook: Phone Number ID milik nomor lain diabaikan', () => {
  const env = ready();
  post(env, waPayload({ text: 'Halo', phoneNumberId: '999' }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
});

test('Webhook: pesan kedaluwarsa (retry lama dari Meta) diabaikan', () => {
  const env = ready();
  post(env, waPayload({ text: 'Lama', timestamp: Math.floor(Date.now() / 1000) - 7200 }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
  assert.equal(sentTexts(env).length, 0);
});

test('Webhook: pesan non-teks dibalas pemberitahuan; status/payload rusak tidak membuat crash', () => {
  const env = ready();
  post(env, waPayload({ type: 'image', id: 'wamid.IMG' }));
  assert.match(sentTexts(env)[0].body, /hanya bisa membaca pesan teks/);
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
  const noBody = env.run('doPost({parameter:{s:"' + SECRET + '"}})').getContent();
  assert.equal(noBody, 'empty');
  assert.equal(env.run('doPost({parameter:{}, postData:{contents:"{bukan json"}})').getContent(), 'bad request');
  assert.equal(env.run('doPost({parameter:{}, postData:{contents:' + JSON.stringify(JSON.stringify({ hello: 1 })) + '}})').getContent(), 'ignored');
  const huge = JSON.stringify({ x: 'a'.repeat(310000) });
  assert.equal(env.run('doPost({parameter:{}, postData:{contents:' + JSON.stringify(huge) + '}})').getContent(), 'too large');
});

test('Rate limit: pesan berlebih ditolak, pemberitahuan hanya sekali per menit', () => {
  const env = ready({ RATE_LIMIT_PER_MINUTE: '2' });
  for (let i = 0; i < 5; i++) post(env, waPayload({ id: 'wamid.R' + i, text: 'pesan ' + i }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 2);
  const texts = sentTexts(env).map((t) => t.body);
  assert.equal(texts.filter((t) => /Terlalu banyak pesan/.test(t)).length, 1);
});

test('Pengguna diblokir (status=blocked di sheet USERS) diabaikan walau ada di allowlist', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.B1', text: 'halo' }));
  const ss = env.spreadsheets.get(env.props.get('SPREADSHEET_ID'));
  ss.getSheetByName('USERS').data[1][3] = 'blocked';
  env.fetchCalls.length = 0;
  post(env, waPayload({ id: 'wamid.B2', text: 'halo lagi' }));
  assert.equal(env.fetchCallsTo(GEMINI).length, 0);
  assert.equal(sentTexts(env).length, 0);
});

test('Error handling: kegagalan Gemini menghasilkan pesan ramah, bukan detail teknis', () => {
  const env = createEnv().setupReady({ GEMINI_FALLBACK_MODEL: 'none', GEMINI_MAX_RETRIES: '0' });
  env.onFetch(GRAPH, env.response(200, {}));
  env.onFetch(GEMINI, env.response(429, { error: { message: 'Resource exhausted quota' } }));
  post(env, waPayload({ id: 'wamid.E1', text: 'halo' }));
  const reply = sentTexts(env)[0].body;
  assert.match(reply, /Kuota layanan AI/);
  assert.ok(!/429|Resource exhausted|quota/i.test(reply));

  env.fetchCalls.length = 0;
  env.setProps({ GEMINI_API_KEY: '' });
  post(env, waPayload({ id: 'wamid.E2', text: 'halo' }));
  assert.match(sentTexts(env)[0].body, /belum dikonfigurasi/);
  const errorLogs = env.sheetRows('BOT_LOGS').filter((l) => l.level === 'ERROR');
  assert.ok(errorLogs.length >= 2);
});

test('Error handling: database belum diinisialisasi memberi pesan ke pengguna, tanpa crash', () => {
  const env = createEnv();
  env.setProps({
    GEMINI_API_KEY: 'k'.repeat(20), WHATSAPP_ACCESS_TOKEN: 't'.repeat(20), WHATSAPP_VERIFY_TOKEN: 'v'.repeat(20),
    WHATSAPP_PHONE_NUMBER_ID: '111222333', ALLOWED_NUMBERS: A, PROXY_SHARED_SECRET: SECRET
  });
  env.onFetch(GRAPH, env.response(200, {}));
  assert.equal(post(env, waPayload({ text: 'halo' })), 'ok');
  assert.match(sentTexts(env)[0].body, /Database belum siap/);
});

test('Error handling: gagal mengirim WhatsApp tidak menghentikan pemrosesan pesan lain', () => {
  const env = createEnv().setupReady();
  env.onFetch(GEMINI, () => geminiOk('jawab'));
  env.onFetch(GRAPH, env.response(500, { error: { message: 'boom' } }));
  assert.equal(post(env, waPayload({ text: 'halo' })), 'ok');
  assert.ok(env.sheetRows('BOT_LOGS').some((l) => l.event === 'send_failed'));
});

test('Memori dimatikan: pesan tidak disimpan dan tidak memakai konteks', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.M1', text: '/memory off' }));
  post(env, waPayload({ id: 'wamid.M2', text: 'rahasia sementara' }));
  assert.equal(env.sheetRows('CHAT_HISTORY').length, 0);
  const body = JSON.parse(env.fetchCallsTo(GEMINI)[0].params.payload);
  assert.equal(body.contents.length, 1);
});

test('Persona dipakai di system prompt dan dapat diganti pengguna', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.P1', text: '/persona singkat' }));
  post(env, waPayload({ id: 'wamid.P2', text: 'jelaskan listrik' }));
  const body = JSON.parse(env.fetchCallsTo(GEMINI)[0].params.payload);
  assert.match(body.systemInstruction.parts[0].text, /Singkat/);
});

test('Ringkasan otomatis berjalan setelah balasan terkirim (tidak menunda balasan)', () => {
  const env = createEnv().setupReady({ SUMMARY_TRIGGER_MESSAGES: '6', SUMMARY_KEEP_RECENT: '2' });
  env.onFetch(GRAPH, env.response(200, {}));
  env.onFetch(GEMINI, (url, params) => {
    const text = JSON.parse(params.payload).contents[0].parts[0].text;
    return geminiOk(text.includes('Transkrip baru') ? '- ringkasan tes' : 'jawaban');
  });
  for (let i = 0; i < 4; i++) post(env, waPayload({ id: 'wamid.S' + i, text: 'pesan ' + i }));
  const summaryRow = env.sheetRows('CONVERSATIONS')[0];
  assert.match(summaryRow.summary, /ringkasan tes/);
  const calls = env.fetchCalls.map((c) => c.url.includes('graph') ? 'WA' : 'GEM');
  const lastSend = calls.lastIndexOf('WA');
  const summarizeCall = env.fetchCalls.findIndex((c) => GEMINI.test(c.url) && JSON.parse(c.params.payload).contents[0].parts[0].text.includes('Transkrip baru'));
  const sendBeforeSummary = env.fetchCalls.slice(0, summarizeCall).some((c) => GRAPH.test(c.url) && JSON.parse(c.params.payload).type === 'text');
  assert.ok(sendBeforeSummary, 'balasan dikirim sebelum ringkasan dibuat');
  assert.ok(lastSend >= 0);
});

test('Format: markdown dari AI dikonversi ke format WhatsApp', () => {
  const env = ready({}, '## Judul\n**Tebal** dan\n* poin');
  post(env, waPayload({ text: 'halo' }));
  assert.equal(sentTexts(env)[0].body, '*Judul*\n*Tebal* dan\n- poin');
});

test('Jawaban terpotong (MAX_TOKENS) diberi catatan; input terlalu panjang dipotong', () => {
  const env = createEnv().setupReady({ MAX_INPUT_CHARS: '200' });
  env.onFetch(GRAPH, env.response(200, {}));
  env.onFetch(GEMINI, env.response(200, { candidates: [{ content: { parts: [{ text: 'Awal jawaban' }] }, finishReason: 'MAX_TOKENS' }] }));
  post(env, waPayload({ text: 'x'.repeat(500) }));
  assert.match(sentTexts(env)[0].body, /Jawaban terpotong/);
  assert.match(sentTexts(env)[0].body, /Pesanmu terlalu panjang/);
  const sent = JSON.parse(env.fetchCallsTo(GEMINI)[0].params.payload).contents[0].parts[0].text;
  assert.equal(sent.length, 200);
});

test('doGet: verifikasi webhook Meta, health check, dan halaman default tidak membocorkan data', () => {
  const env = ready();
  const get = (p) => env.run(`doGet(${JSON.stringify({ parameter: p })})`).getContent();
  assert.equal(get({ 'hub.mode': 'subscribe', 'hub.verify_token': 'test-verify-token-0123456789', 'hub.challenge': 'CHALLENGE42' }), 'CHALLENGE42');
  assert.equal(get({ 'hub.mode': 'subscribe', 'hub.verify_token': 'salah', 'hub.challenge': 'CHALLENGE42' }), 'forbidden');
  assert.deepEqual(JSON.parse(get({ route: 'health' })), { ok: true, name: 'MyLife AI', version: '1.0.0' });
  assert.equal(get({}), 'MyLife AI is running.');
  assert.ok(!get({ route: 'health' }).includes('TEST_'));
});

test('API JSON: nonaktif secara default; aktif butuh API key; tetap memakai allowlist & isolasi', () => {
  const body = (o) => ({ parameter: {}, postData: { contents: JSON.stringify(Object.assign({ route: 'chat', user: A, text: 'halo', message_id: 'api-1' }, o)) } });
  const env = ready();
  assert.equal(JSON.parse(env.run(`doPost(${JSON.stringify(body({}))})`).getContent()).ok, false);

  const on = ready({ API_ENABLED: 'true', API_KEY: 'api-key-for-tests-0123456789' });
  const call = (o) => JSON.parse(on.run(`doPost(${JSON.stringify(body(o))})`).getContent());
  assert.equal(call({ api_key: 'salah' }).ok, false);
  assert.equal(call({}).ok, false, 'tanpa api_key');
  const ok = call({ api_key: 'api-key-for-tests-0123456789' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.replies, ['Halo, ini jawaban AI.']);
  const denied = call({ api_key: 'api-key-for-tests-0123456789', user: '6289999999999', message_id: 'api-2' });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 'unauthorized');
  assert.equal(on.fetchCallsTo(GRAPH).length, 0, 'API tidak mengirim lewat WhatsApp');
});

test('Deduplikasi: command yang dikirim ulang Meta tidak dijawab dua kali (command tidak punya jejak di riwayat)', () => {
  const env = ready();
  post(env, waPayload({ id: 'wamid.CMD1', text: '/help' }));
  post(env, waPayload({ id: 'wamid.CMD1', text: '/help' }));
  assert.equal(sentTexts(env).length, 1, 'hanya satu balasan /help');
  post(env, waPayload({ id: 'wamid.CMD2', text: '/help' }));
  assert.equal(sentTexts(env).length, 2, 'pesan berbeda tetap dijawab');
  assert.ok(env.sheetRows('BOT_LOGS').some((l) => l.event === 'duplicate'));
});

test('Deduplikasi: dua pengguna berbeda dengan ID pesan yang sama tidak saling memblokir kanal berbeda', () => {
  const env = ready({ API_ENABLED: 'true', API_KEY: 'api-key-for-tests-0123456789' });
  post(env, waPayload({ id: 'sama-1', text: '/help' }));
  const api = JSON.parse(env.run(`doPost(${JSON.stringify({ parameter: {}, postData: { contents: JSON.stringify({ route: 'chat', api_key: 'api-key-for-tests-0123456789', user: '6281111111111', text: '/help', message_id: 'sama-1' }) } })})`).getContent());
  assert.equal(api.ok, true, 'kunci dedupe memuat nama kanal');
});
