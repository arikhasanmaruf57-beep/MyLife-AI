/**
 * WhatsApp Adapter: SATU-SATUNYA modul yang mengenal format WhatsApp Cloud API (Meta).
 * Logika bisnis ada di ChatService sehingga backend dapat dipakai ulang oleh klien lain (mis. Android).
 *
 * KETERBATASAN KEAMANAN APPS SCRIPT:
 * doPost(e) di Apps Script TIDAK menyediakan header HTTP, sehingga header X-Hub-Signature-256
 * dari Meta tidak dapat dibaca dan tanda tangan webhook tidak dapat diverifikasi di sini.
 * Solusinya (WEBHOOK_MODE=proxy): Cloudflare Worker (folder cloudflare-worker/) memverifikasi
 * signature, lalu meneruskan ke Apps Script dengan rahasia bersama PROXY_SHARED_SECRET.
 * WEBHOOK_MODE=direct hanya untuk uji coba dan TIDAK terverifikasi.
 */
var WhatsAppAdapter = {
  GRAPH_BASE: 'https://graph.facebook.com',

  /** Verifikasi webhook (GET) dari Meta. Mengembalikan {ok, challenge}. */
  verifyWebhook: function (params) {
    var p = params || {};
    var expected = Config.get('WHATSAPP_VERIFY_TOKEN');
    var ok = p['hub.mode'] === 'subscribe' && Utils.constantTimeEquals(String(p['hub.verify_token'] || ''), expected);
    return { ok: ok, challenge: ok ? String(p['hub.challenge'] || '') : '' };
  },

  /**
   * Memeriksa apakah permintaan POST berasal dari jalur tepercaya.
   * @return {{ok:boolean, verified:boolean, reason:string}} verified=true hanya jika lewat proxy ber-secret.
   */
  authenticate: function (e) {
    var mode = Config.get('WEBHOOK_MODE');
    if (mode === 'direct') {
      return { ok: true, verified: false, reason: 'direct: signature tidak diverifikasi' };
    }
    var secret = Config.get('PROXY_SHARED_SECRET');
    var provided = (e && e.parameter && e.parameter.s) || '';
    if (!secret) return { ok: false, verified: false, reason: 'PROXY_SHARED_SECRET belum diatur' };
    if (!Utils.constantTimeEquals(String(provided), secret)) {
      return { ok: false, verified: false, reason: 'secret proxy tidak cocok' };
    }
    return { ok: true, verified: true, reason: 'proxy terverifikasi' };
  },

  /**
   * Mengurai payload webhook menjadi pesan dan status yang sudah dinormalisasi.
   * Struktur: entry[].changes[].value.{metadata, contacts, messages, statuses}
   */
  parsePayload: function (payload) {
    var out = { messages: [], statuses: [] };
    var entries = (payload && payload.entry) || [];
    entries.forEach(function (entry) {
      ((entry && entry.changes) || []).forEach(function (change) {
        var value = (change && change.value) || {};
        var phoneNumberId = (value.metadata && value.metadata.phone_number_id) || '';
        var names = {};
        (value.contacts || []).forEach(function (c) {
          if (c && c.wa_id) names[c.wa_id] = (c.profile && c.profile.name) || '';
        });
        (value.messages || []).forEach(function (m) {
          if (!m) return;
          var text = '';
          var supported = true;
          if (m.type === 'text') {
            text = (m.text && m.text.body) || '';
          } else if (m.type === 'button') {
            text = (m.button && (m.button.text || m.button.payload)) || '';
          } else if (m.type === 'interactive' && m.interactive) {
            var r = m.interactive.button_reply || m.interactive.list_reply || {};
            text = r.title || r.id || '';
          } else {
            supported = false;
          }
          out.messages.push({
            messageId: m.id || '',
            from: m.from || '',
            name: names[m.from] || '',
            timestamp: m.timestamp || '',
            type: m.type || 'unknown',
            text: text,
            supported: supported,
            phoneNumberId: phoneNumberId
          });
        });
        (value.statuses || []).forEach(function (s) {
          if (s) out.statuses.push({ id: s.id || '', status: s.status || '', errors: s.errors || null, phoneNumberId: phoneNumberId });
        });
      });
    });
    return out;
  },

  _endpoint: function () {
    return this.GRAPH_BASE + '/' + Config.get('WHATSAPP_GRAPH_VERSION') + '/' + encodeURIComponent(Config.get('WHATSAPP_PHONE_NUMBER_ID')) + '/messages';
  },

  _post: function (body) {
    var token = Config.get('WHATSAPP_ACCESS_TOKEN');
    if (!token || !Config.get('WHATSAPP_PHONE_NUMBER_ID')) {
      throw new AppError('CONFIG_MISSING', 'WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID belum diisi.');
    }
    var res = Http.request(this._endpoint(), {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify(body)
    }, { maxRetries: 2, budgetMs: 20000 });
    if (res.networkError) throw new AppError('WHATSAPP_ERROR', 'Gagal menghubungi WhatsApp API: ' + res.networkError);
    if (res.status < 200 || res.status >= 300) {
      var json = Utils.parseJson(res.text, null);
      var err = (json && json.error) || {};
      throw new AppError('WHATSAPP_ERROR', 'WhatsApp API menolak permintaan (HTTP ' + res.status + ').',
        'code=' + (err.code || '?') + ' ' + Utils.truncate(err.message || res.text, 300));
    }
    return Utils.parseJson(res.text, {});
  },

  /** Mengirim teks; otomatis dipecah bila lebih dari ~3800 karakter. Mengembalikan jumlah pesan terkirim. */
  sendText: function (to, text) {
    var chunks = Utils.splitMessage(text, 3800);
    for (var i = 0; i < chunks.length; i++) {
      this._post({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: to,
        type: 'text',
        text: { preview_url: false, body: chunks[i] }
      });
    }
    return chunks.length;
  },

  /** Menandai pesan masuk sebagai sudah dibaca (centang biru). */
  markRead: function (messageId) {
    if (!messageId) return;
    this._post({ messaging_product: 'whatsapp', status: 'read', message_id: messageId });
  },

  /**
   * Mengirim pesan template (mis. "hello_world" untuk uji koneksi).
   * Pesan di luar jendela layanan 24 jam HARUS memakai template yang disetujui Meta.
   */
  sendTemplate: function (to, templateName, languageCode) {
    return this._post({
      messaging_product: 'whatsapp',
      to: to,
      type: 'template',
      template: { name: templateName, language: { code: languageCode || 'en_US' } }
    });
  }
};
