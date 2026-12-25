'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, geminiOk, waPayload } = require('./helpers/gas-mock');

const GEMINI = /generativelanguage\.googleapis\.com/;

// ------------------------------------------------------------------ Gemini
test('Gemini: bentuk permintaan, endpoint, dan API key hanya di header (bukan URL)', () => {
  const env = createEnv().setupReady({ GEMINI_MODEL: 'models/gemini-uji' });
  env.onFetch(GEMINI, geminiOk('Halo!'));
  const out = env.json('GeminiService.generate({systemPrompt:"SISTEM", messages:[{role:"user",text:"Hai"},{role:"model",text:"Yo"},{role:"user",text:"Lagi"}]})');
  assert.equal(out.text, 'Halo!');
  assert.equal(out.usage.total, 15);
  const call = env.fetchCalls[0];
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-uji:generateContent');
  assert.ok(!call.url.includes('TEST_GEMINI_KEY'), 'key tidak boleh ada di URL');
  assert.equal(call.params.headers['x-goog-api-key'], 'TEST_GEMINI_KEY_123456');
  const body = JSON.parse(call.params.payload);
  assert.equal(body.systemInstruction.parts[0].text, 'SISTEM');
  assert.deepEqual(body.contents.map((c) => c.role), ['user', 'model', 'user']);
  assert.equal(body.generationConfig.maxOutputTokens, 2048);
  assert.equal(body.generationConfig.temperature, 0.7);
  assert.equal(call.params.muteHttpExceptions, true);
});

test('Gemini: model dapat diganti lewat konfigurasi', () => {
  const env = createEnv().setupReady({ GEMINI_MODEL: 'model-kustom-1' });
  env.onFetch(GEMINI, geminiOk('ok'));
  env.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})');
  assert.match(env.fetchCalls[0].url, /models\/model-kustom-1:generateContent$/);
});

test('Gemini: tanpa API key -> CONFIG_MISSING tanpa memanggil jaringan', () => {
  const env = createEnv();
  assert.throws(() => env.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})'), (e) => e.code === 'CONFIG_MISSING');
  assert.equal(env.fetchCalls.length, 0);
});

test('Gemini: rate limit 429 dicoba ulang lalu berhasil (dengan backoff)', () => {
  const env = createEnv().setupReady();
  env.onFetch(GEMINI, [env.response(429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }, { 'Retry-After': '2' }), geminiOk('berhasil')]);
  const out = env.json('GeminiService.generate({messages:[{role:"user",text:"x"}]})');
  assert.equal(out.text, 'berhasil');
  assert.equal(env.fetchCalls.length, 2);
  assert.deepEqual(env.state.sleeps, [2000], 'menghormati Retry-After');
});

test('Gemini: 429 terus-menerus -> pindah ke model cadangan; jika cadangan juga gagal -> GEMINI_RATE_LIMIT', () => {
  const env = createEnv().setupReady({ GEMINI_MODEL: 'utama', GEMINI_FALLBACK_MODEL: 'cadangan', GEMINI_MAX_RETRIES: '0' });
  env.onFetch((u) => u.includes('/utama:'), env.response(429, { error: { message: 'quota' } }));
  env.onFetch((u) => u.includes('/cadangan:'), geminiOk('dari cadangan'));
  const out = env.json('GeminiService.generate({messages:[{role:"user",text:"x"}]})');
  assert.equal(out.text, 'dari cadangan');
  assert.equal(out.model, 'cadangan');

  const env2 = createEnv().setupReady({ GEMINI_MAX_RETRIES: '0' });
  env2.onFetch(GEMINI, env2.response(429, { error: { message: 'quota' } }));
  assert.throws(() => env2.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})'), (e) => e.code === 'GEMINI_RATE_LIMIT');
});

test('Gemini: model tidak ditemukan (404) memakai cadangan; auth salah TIDAK memakai cadangan', () => {
  const env = createEnv().setupReady({ GEMINI_MODEL: 'salah', GEMINI_FALLBACK_MODEL: 'cadangan' });
  env.onFetch((u) => u.includes('/salah:'), env.response(404, { error: { message: 'models/salah is not found' } }));
  env.onFetch((u) => u.includes('/cadangan:'), geminiOk('ok'));
  assert.equal(env.json('GeminiService.generate({messages:[{role:"user",text:"x"}]})').text, 'ok');

  const env2 = createEnv().setupReady();
  env2.onFetch(GEMINI, env2.response(400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }));
  assert.throws(() => env2.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})'), (e) => e.code === 'GEMINI_AUTH');
  assert.equal(env2.fetchCalls.length, 1, 'tidak mencoba cadangan untuk error auth');
});

test('Gemini: error jaringan/timeout dan 500 -> GEMINI_UNAVAILABLE setelah percobaan ulang', () => {
  const env = createEnv().setupReady({ GEMINI_FALLBACK_MODEL: 'none' });
  env.onFetch(GEMINI, new Error('Timeout: request exceeded'));
  assert.throws(() => env.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})'), (e) => e.code === 'GEMINI_UNAVAILABLE');
  assert.equal(env.fetchCalls.length, 3, '1 percobaan + 2 ulang');
  const env2 = createEnv().setupReady({ GEMINI_FALLBACK_MODEL: 'none', GEMINI_MAX_RETRIES: '1' });
  env2.onFetch(GEMINI, env2.response(503, { error: { message: 'overloaded' } }));
  assert.throws(() => env2.run('GeminiService.generate({messages:[{role:"user",text:"x"}]})'), (e) => e.code === 'GEMINI_UNAVAILABLE');
});

test('Gemini: jawaban diblokir / kosong / bagian "thought" diabaikan', () => {
  const env = createEnv().setupReady();
  const parse = (json) => env.run(`GeminiService.parseResponse(${JSON.stringify(json)}, "m")`);
  assert.throws(() => parse({ promptFeedback: { blockReason: 'SAFETY' } }), (e) => e.code === 'GEMINI_BLOCKED');
  assert.throws(() => parse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }), (e) => e.code === 'GEMINI_BLOCKED');
  assert.throws(() => parse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '  ' }] } }] }), (e) => e.code === 'GEMINI_EMPTY');
  assert.throws(() => parse(null), (e) => e.code === 'GEMINI_EMPTY');
  const r = env.json(`GeminiService.parseResponse(${JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'pikiran', thought: true }, { text: 'Jawaban ' }, { text: 'akhir' }] } }] })}, "m")`);
  assert.equal(r.text, 'Jawaban akhir');
});

test('Gemini.listModels: hanya model dengan generateContent', () => {
  const env = createEnv().setupReady();
  env.onFetch(/\/v1beta\/models\?/, env.response(200, { models: [
    { name: 'models/a-flash', supportedGenerationMethods: ['generateContent', 'countTokens'] },
    { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }
  ] }));
  assert.deepEqual(env.json('GeminiService.listModels()'), ['a-flash']);
  assert.equal(env.fetchCalls[0].params.headers['x-goog-api-key'], 'TEST_GEMINI_KEY_123456');
});

// ------------------------------------------------------------------ WhatsApp
test('WhatsApp.verifyWebhook: token benar -> challenge; salah/mode salah -> ditolak', () => {
  const env = createEnv().setupReady();
  const v = (p) => env.json(`WhatsAppAdapter.verifyWebhook(${JSON.stringify(p)})`);
  assert.deepEqual(v({ 'hub.mode': 'subscribe', 'hub.verify_token': 'test-verify-token-0123456789', 'hub.challenge': '12345' }), { ok: true, challenge: '12345' });
  assert.equal(v({ 'hub.mode': 'subscribe', 'hub.verify_token': 'salah', 'hub.challenge': '1' }).ok, false);
  assert.equal(v({ 'hub.mode': 'unsubscribe', 'hub.verify_token': 'test-verify-token-0123456789', 'hub.challenge': '1' }).ok, false);
  assert.equal(v({}).ok, false);
  const bare = createEnv();
  assert.equal(bare.json('WhatsAppAdapter.verifyWebhook({"hub.mode":"subscribe","hub.verify_token":"","hub.challenge":"1"})').ok, false, 'token kosong tidak boleh lolos');
});

test('WhatsApp.authenticate: mode proxy menuntut secret; mode direct ditandai tidak terverifikasi', () => {
  const env = createEnv().setupReady();
  const auth = (e) => env.json(`WhatsAppAdapter.authenticate(${JSON.stringify(e)})`);
  assert.deepEqual(auth({ parameter: { s: 'proxy-secret-for-tests-0123456789' } }), { ok: true, verified: true, reason: 'proxy terverifikasi' });
  assert.equal(auth({ parameter: { s: 'salah' } }).ok, false);
  assert.equal(auth({ parameter: {} }).ok, false);
  assert.equal(auth({}).ok, false);
  env.setProps({ WEBHOOK_MODE: 'direct' });
  const direct = auth({ parameter: {} });
  assert.equal(direct.ok, true);
  assert.equal(direct.verified, false, 'direct TIDAK boleh mengaku terverifikasi');
  env.setProps({ WEBHOOK_MODE: 'proxy', PROXY_SHARED_SECRET: '' });
  assert.equal(auth({ parameter: { s: '' } }).ok, false, 'secret kosong tidak boleh cocok dengan parameter kosong');
});

test('WhatsApp.parsePayload: teks, tombol, interaktif, media, status, dan payload rusak', () => {
  const env = createEnv();
  const parse = (p) => env.json(`WhatsAppAdapter.parsePayload(${JSON.stringify(p)})`);
  const text = parse(waPayload({ text: 'Halo dunia', name: 'Siti' }));
  assert.equal(text.messages.length, 1);
  assert.deepEqual(
    { text: text.messages[0].text, name: text.messages[0].name, type: text.messages[0].type, supported: text.messages[0].supported },
    { text: 'Halo dunia', name: 'Siti', type: 'text', supported: true }
  );
  assert.equal(parse(waPayload({ type: 'image' })).messages[0].supported, false);

  const interactive = waPayload();
  interactive.entry[0].changes[0].value.messages = [{ from: '6281', id: 'x', timestamp: '1', type: 'interactive', interactive: { button_reply: { id: 'b1', title: 'Ya' } } }];
  assert.equal(parse(interactive).messages[0].text, 'Ya');

  const statusOnly = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, statuses: [{ id: 's', status: 'failed', errors: [{ code: 131047 }] }] } }] }] };
  const st = parse(statusOnly);
  assert.equal(st.messages.length, 0);
  assert.equal(st.statuses[0].status, 'failed');

  for (const bad of [null, {}, { entry: null }, { entry: [null] }, { entry: [{ changes: [null] }] }, { entry: [{ changes: [{ value: { messages: [null] } }] }] }]) {
    assert.deepEqual(parse(bad), { messages: [], statuses: [] });
  }
});

test('WhatsApp.sendText: endpoint, header Authorization, body, dan pemecahan pesan panjang', () => {
  const env = createEnv().setupReady({ WHATSAPP_GRAPH_VERSION: 'v99.0' });
  env.onFetch('graph.facebook.com', env.response(200, { messages: [{ id: 'wamid.OUT' }] }));
  const n = env.run('WhatsAppAdapter.sendText("6281111111111", "Halo")');
  assert.equal(n, 1);
  const call = env.fetchCalls[0];
  assert.equal(call.url, 'https://graph.facebook.com/v99.0/111222333/messages');
  assert.equal(call.params.headers.Authorization, 'Bearer TEST_WA_TOKEN_123456');
  assert.deepEqual(JSON.parse(call.params.payload), {
    messaging_product: 'whatsapp', recipient_type: 'individual', to: '6281111111111', type: 'text', text: { preview_url: false, body: 'Halo' }
  });
  const longText = Array.from({ length: 40 }, (_, i) => `Baris ${i} ` + 'y'.repeat(300)).join('\n\n');
  env.fetchCalls.length = 0;
  const count = env.run(`WhatsAppAdapter.sendText("6281111111111", ${JSON.stringify(longText)})`);
  assert.ok(count >= 3);
  assert.equal(env.fetchCalls.length, count);
  env.fetchCalls.forEach((c) => assert.ok(JSON.parse(c.params.payload).text.body.length <= 3800));
});

test('WhatsApp: error API dilaporkan tanpa membocorkan token; markRead & template benar', () => {
  const env = createEnv().setupReady();
  env.onFetch('graph.facebook.com', env.response(400, { error: { code: 131047, message: 'Re-engagement message' } }));
  try {
    env.run('WhatsAppAdapter.sendText("6281111111111", "x")');
    assert.fail('harus melempar');
  } catch (e) {
    assert.equal(e.code, 'WHATSAPP_ERROR');
    assert.match(e.details, /131047/);
    assert.ok(!String(e.message + e.details).includes('TEST_WA_TOKEN'));
  }
  const env2 = createEnv().setupReady();
  env2.onFetch('graph.facebook.com', env2.response(200, { success: true }));
  env2.run('WhatsAppAdapter.markRead("wamid.IN")');
  assert.deepEqual(JSON.parse(env2.fetchCalls[0].params.payload), { messaging_product: 'whatsapp', status: 'read', message_id: 'wamid.IN' });
  env2.run('WhatsAppAdapter.sendTemplate("6281111111111", "hello_world", "en_US")');
  assert.equal(JSON.parse(env2.fetchCalls[1].params.payload).template.name, 'hello_world');
  const bare = createEnv();
  assert.throws(() => bare.run('WhatsAppAdapter.sendText("62811", "x")'), (e) => e.code === 'CONFIG_MISSING');
});
