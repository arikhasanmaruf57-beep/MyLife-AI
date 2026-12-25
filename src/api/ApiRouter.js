/**
 * API Layer: pintu masuk HTTP (doGet/doPost di main.js memanggil modul ini).
 *
 * Rute:
 *   GET  ?hub.mode=subscribe&...        -> verifikasi webhook Meta
 *   GET  ?route=health                  -> {ok, name, version} (tanpa data sensitif)
 *   POST body.object = whatsapp_business_account -> webhook WhatsApp
 *   POST {route:"chat", api_key, user, text}     -> klien lain (Android dsb.); NONAKTIF kecuali API_ENABLED=true
 *
 * KETERBATASAN APPS SCRIPT: ContentService tidak dapat mengatur kode status HTTP, jadi respons selalu 200.
 * Penolakan ditandai di isi respons dan di BOT_LOGS.
 */
var ApiRouter = {
  MAX_BODY_CHARS: 300000,

  _text: function (text) {
    return ContentService.createTextOutput(String(text)).setMimeType(ContentService.MimeType.TEXT);
  },

  _json: function (obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  },

  handleGet: function (e) {
    try {
      var params = (e && e.parameter) || {};
      if (params['hub.mode']) {
        var v = WhatsAppAdapter.verifyWebhook(params);
        if (!v.ok) {
          Log.warn('api', 'verify_failed', 'Verifikasi webhook gagal (verify token tidak cocok).');
          return this._text('forbidden');
        }
        Log.info('api', 'verify_ok', 'Webhook berhasil diverifikasi oleh Meta.');
        return this._text(v.challenge);
      }
      if (params.route === 'health') {
        return this._json({ ok: true, name: APP.NAME, version: APP.VERSION });
      }
      return this._text(APP.NAME + ' is running.');
    } catch (err) {
      Log.error('api', 'get_failed', String((err && err.message) || err));
      return this._text('error');
    } finally {
      Log.flush();
    }
  },

  handlePost: function (e) {
    try {
      var raw = e && e.postData && e.postData.contents;
      if (!raw) return this._text('empty');
      if (raw.length > this.MAX_BODY_CHARS) {
        Log.warn('api', 'too_large', 'Body terlalu besar ditolak.');
        return this._text('too large');
      }
      var payload = Utils.parseJson(raw, null);
      if (!payload || typeof payload !== 'object') {
        Log.warn('api', 'bad_json', 'Body bukan JSON yang valid.');
        return this._text('bad request');
      }
      if (payload.object === 'whatsapp_business_account') {
        var summary = WebhookHandler.handleEvent(payload, e);
        return this._text(summary.accepted ? 'ok' : 'forbidden');
      }
      if (payload.route === 'chat') return this._json(this._handleChat(payload));
      return this._text('ignored');
    } catch (err) {
      Log.error('api', 'post_failed', String((err && err.message) || err), err && err.details);
      return this._text('error');
    } finally {
      Log.flush();
    }
  },

  /** Endpoint JSON untuk klien non-WhatsApp. Memakai ChatService yang sama, allowlist yang sama. */
  _handleChat: function (body) {
    if (!Config.get('API_ENABLED')) return { ok: false, error: 'API nonaktif.' };
    var key = Config.get('API_KEY');
    if (!key || !Utils.constantTimeEquals(String(body.api_key || ''), key)) {
      Log.warn('api', 'api_auth_failed', 'API key salah pada route chat.');
      return { ok: false, error: 'Tidak diizinkan.' };
    }
    var result = ChatService.handleMessage({
      channel: 'api',
      userId: String(body.user || ''),
      messageId: body.message_id ? String(body.message_id) : '',
      text: String(body.text || ''),
      displayName: body.name ? String(body.name) : ''
    });
    if (typeof result.followUp === 'function') {
      try { result.followUp(); } catch (e) { Log.warn('api', 'followup_failed', String(e && e.message)); }
    }
    return { ok: result.status === 'ok' || result.status === 'command', status: result.status, replies: result.replies };
  }
};
