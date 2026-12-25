/**
 * MyLife AI - Cloudflare Worker (proxy webhook WhatsApp)
 *
 * MENGAPA ADA WORKER INI?
 * Google Apps Script tidak bisa membaca header HTTP pada doPost(e), sehingga header
 * X-Hub-Signature-256 dari Meta tidak dapat diverifikasi di sana. Worker ini:
 *   1. Menerima webhook dari Meta.
 *   2. Memverifikasi X-Hub-Signature-256 (HMAC-SHA256 dengan App Secret Meta).
 *   3. Langsung membalas 200 ke Meta (agar Meta tidak mengirim ulang karena Apps Script lambat).
 *   4. Meneruskan body ke Apps Script dengan parameter ?s=<PROXY_SHARED_SECRET>.
 *
 * Variabel/secret yang dibutuhkan (diatur lewat `wrangler secret put`, JANGAN ditulis di file ini):
 *   META_APP_SECRET       App Secret aplikasi Meta (App Settings > Basic)
 *   GAS_WEBHOOK_URL       URL web app Apps Script (berakhiran /exec)
 *   PROXY_SHARED_SECRET   harus SAMA dengan Script Property PROXY_SHARED_SECRET
 */

const MAX_BODY_BYTES = 256 * 1024;

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

/** Memverifikasi header "sha256=<hex>" terhadap body mentah. Perbandingan dilakukan oleh crypto.subtle.verify (waktu konstan). */
export async function verifySignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const sig = hexToBytes(signatureHeader.slice('sha256='.length));
  if (!sig) return false;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
  );
  return crypto.subtle.verify('HMAC', key, sig, rawBody);
}

function gasUrl(env, search) {
  const url = new URL(env.GAS_WEBHOOK_URL);
  for (const [k, v] of new URLSearchParams(search)) url.searchParams.set(k, v);
  url.searchParams.set('s', env.PROXY_SHARED_SECRET);
  return url.toString();
}

export default {
  async fetch(request, env, ctx) {
    if (!env.META_APP_SECRET || !env.GAS_WEBHOOK_URL || !env.PROXY_SHARED_SECRET) {
      return new Response('Worker belum dikonfigurasi', { status: 500 });
    }
    const incoming = new URL(request.url);

    // Verifikasi webhook (GET) dari Meta: teruskan ke Apps Script yang memeriksa verify token.
    if (request.method === 'GET') {
      if (!incoming.searchParams.has('hub.mode')) return new Response('MyLife AI proxy aktif', { status: 200 });
      const upstream = await fetch(gasUrl(env, incoming.search), { redirect: 'follow' });
      const text = await upstream.text();
      const ok = upstream.ok && text && text !== 'forbidden';
      return new Response(ok ? text : 'forbidden', { status: ok ? 200 : 403 });
    }

    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

    const length = Number(request.headers.get('content-length') || 0);
    if (length > MAX_BODY_BYTES) return new Response('Payload too large', { status: 413 });

    const rawBody = await request.arrayBuffer();
    if (rawBody.byteLength > MAX_BODY_BYTES) return new Response('Payload too large', { status: 413 });

    const valid = await verifySignature(rawBody, request.headers.get('x-hub-signature-256'), env.META_APP_SECRET);
    if (!valid) return new Response('Invalid signature', { status: 401 });

    // Balas 200 ke Meta segera; teruskan ke Apps Script di latar belakang.
    ctx.waitUntil(
      fetch(gasUrl(env, ''), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: rawBody,
        redirect: 'follow'
      }).catch((err) => console.error('Gagal meneruskan ke Apps Script:', err && err.message))
    );
    return new Response('EVENT_RECEIVED', { status: 200 });
  }
};
