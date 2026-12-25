'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WORKER = pathToFileURL(path.join(__dirname, '..', 'cloudflare-worker', 'worker.mjs')).href;
const ENV = { META_APP_SECRET: 'meta-app-secret-for-tests', GAS_WEBHOOK_URL: 'https://script.google.com/macros/s/AKfycbTEST/exec', PROXY_SHARED_SECRET: 'proxy-secret-for-tests-0123456789' };
const sign = (body, secret = ENV.META_APP_SECRET) => 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

function makeRequest(body, headers = {}, method = 'POST', url = 'https://worker.example/') {
  return new Request(url, { method, headers, body: method === 'POST' ? body : undefined });
}

async function withFetchMock(fn) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('OK-FROM-GAS', { status: 200 }); };
  try { await fn(calls); } finally { globalThis.fetch = original; }
}

function ctxMock() {
  const pending = [];
  return { waitUntil: (p) => pending.push(p), settle: () => Promise.all(pending) };
}

test('Worker.verifySignature: HMAC sah diterima, selain itu ditolak', async () => {
  const { verifySignature } = await import(WORKER);
  const body = Buffer.from('{"a":1}');
  assert.equal(await verifySignature(body, sign(body), ENV.META_APP_SECRET), true);
  assert.equal(await verifySignature(body, sign(body, 'secret-lain'), ENV.META_APP_SECRET), false);
  assert.equal(await verifySignature(Buffer.from('{"a":2}'), sign(body), ENV.META_APP_SECRET), false, 'body diubah');
  for (const bad of [null, '', 'sha256=', 'sha256=zz', 'md5=abcd', 'sha256=abc', sign(body).replace('sha256=', '')]) {
    assert.equal(await verifySignature(body, bad, ENV.META_APP_SECRET), false, String(bad));
  }
  assert.equal(await verifySignature(body, sign(body), ''), false);
});

test('Worker: signature sah -> balas 200 cepat dan teruskan body UTUH ke Apps Script dengan secret', async () => {
  const worker = (await import(WORKER)).default;
  await withFetchMock(async (calls) => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const ctx = ctxMock();
    const res = await worker.fetch(makeRequest(body, { 'x-hub-signature-256': sign(body), 'content-type': 'application/json' }), ENV, ctx);
    assert.equal(res.status, 200);
    await ctx.settle();
    assert.equal(calls.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(url.origin + url.pathname, 'https://script.google.com/macros/s/AKfycbTEST/exec');
    assert.equal(url.searchParams.get('s'), ENV.PROXY_SHARED_SECRET);
    assert.equal(Buffer.from(calls[0].init.body).toString(), body);
    assert.equal(calls[0].init.redirect, 'follow');
  });
});

test('Worker: signature salah/hilang -> 401 dan TIDAK meneruskan apa pun', async () => {
  const worker = (await import(WORKER)).default;
  await withFetchMock(async (calls) => {
    const body = '{"object":"whatsapp_business_account"}';
    for (const headers of [{}, { 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) }, { 'x-hub-signature-256': sign(body, 'palsu') }]) {
      const res = await worker.fetch(makeRequest(body, headers), ENV, ctxMock());
      assert.equal(res.status, 401);
    }
    assert.equal(calls.length, 0);
  });
});

test('Worker: GET verifikasi diteruskan dengan secret; method lain & konfigurasi kosong ditolak', async () => {
  const worker = (await import(WORKER)).default;
  await withFetchMock(async (calls) => {
    const res = await worker.fetch(makeRequest(null, {}, 'GET', 'https://w.example/?hub.mode=subscribe&hub.verify_token=T&hub.challenge=777'), ENV, ctxMock());
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'OK-FROM-GAS');
    const url = new URL(calls[0].url);
    assert.equal(url.searchParams.get('hub.challenge'), '777');
    assert.equal(url.searchParams.get('s'), ENV.PROXY_SHARED_SECRET);
    assert.equal((await worker.fetch(makeRequest(null, {}, 'PUT'), ENV, ctxMock())).status, 405);
    assert.equal((await worker.fetch(makeRequest('x'), {}, ctxMock())).status, 500);
    const plain = await worker.fetch(makeRequest(null, {}, 'GET'), ENV, ctxMock());
    assert.equal(calls.length, 1, 'GET tanpa hub.mode tidak diteruskan');
    assert.equal(plain.status, 200);
  });
});

test('Worker: verifikasi ditolak Apps Script (verify token salah) -> 403', async () => {
  const worker = (await import(WORKER)).default;
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('forbidden', { status: 200 });
  try {
    const res = await worker.fetch(makeRequest(null, {}, 'GET', 'https://w.example/?hub.mode=subscribe&hub.verify_token=X&hub.challenge=1'), ENV, ctxMock());
    assert.equal(res.status, 403);
  } finally { globalThis.fetch = original; }
});

test('Worker: payload terlalu besar ditolak', async () => {
  const worker = (await import(WORKER)).default;
  await withFetchMock(async (calls) => {
    const body = 'x'.repeat(300 * 1024);
    const res = await worker.fetch(makeRequest(body, { 'x-hub-signature-256': sign(body), 'content-length': String(body.length) }), ENV, ctxMock());
    assert.equal(res.status, 413);
    assert.equal(calls.length, 0);
  });
});
