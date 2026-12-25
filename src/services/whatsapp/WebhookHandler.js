/**
 * Webhook Handler: menghubungkan WhatsAppAdapter dengan ChatService.
 * Alur setiap pesan: validasi sumber -> baca-tandai -> ChatService (logika bisnis) -> kirim balasan.
 *
 * Bot hanya membalas pesan yang masuk (di dalam jendela layanan 24 jam), jadi tidak memerlukan
 * template pesan untuk percakapan normal.
 */
var WebhookHandler = {
  /** Menangani event POST dari Meta. Selalu mengembalikan ringkasan; tidak melempar error. */
  handleEvent: function (payload, e) {
    var summary = { accepted: false, processed: 0, ignored: 0, errors: 0, verified: false };
    var auth = WhatsAppAdapter.authenticate(e);
    if (!auth.ok) {
      Log.warn('webhook', 'auth_failed', 'Permintaan webhook ditolak: ' + auth.reason);
      return summary;
    }
    summary.accepted = true;
    summary.verified = auth.verified;

    var parsed = WhatsAppAdapter.parsePayload(payload);
    var ourNumberId = Config.get('WHATSAPP_PHONE_NUMBER_ID');

    parsed.statuses.forEach(function (s) {
      if (s.status === 'failed') {
        Log.warn('webhook', 'delivery_failed', 'Pesan keluar gagal terkirim.', JSON.stringify(s.errors));
      }
    });

    parsed.messages.forEach(function (m) {
      try {
        if (m.phoneNumberId && ourNumberId && m.phoneNumberId !== ourNumberId) {
          summary.ignored++;
          Log.warn('webhook', 'wrong_number', 'Pesan untuk Phone Number ID lain diabaikan.');
          return;
        }
        var phone = Utils.normalizePhone(m.from);
        if (!phone) {
          summary.ignored++;
          Log.warn('webhook', 'no_sender', 'Pesan tanpa nomor pengirim yang valid diabaikan (mis. pengguna dengan username tanpa nomor).');
          return;
        }
        WebhookHandler._processMessage(phone, m, summary);
      } catch (err) {
        summary.errors++;
        Log.error('webhook', 'message_failed', 'Gagal memproses pesan: ' + ((err && err.message) || err), err && err.details);
      }
    });
    return summary;
  },

  _processMessage: function (phone, m, summary) {
    if (UserService.isAllowed(phone)) {
      try { WhatsAppAdapter.markRead(m.messageId); } catch (e) {
        Log.debug('webhook', 'mark_read_failed', 'Gagal menandai dibaca: ' + e.message);
      }
    }
    var result = ChatService.handleMessage({
      channel: 'whatsapp',
      userId: phone,
      messageId: m.messageId,
      text: m.text,
      supported: m.supported,
      displayName: m.name,
      timestamp: m.timestamp
    });
    if (result.status === 'ok' || result.status === 'command') summary.processed++; else summary.ignored++;

    result.replies.forEach(function (reply) {
      try {
        WhatsAppAdapter.sendText(phone, reply);
      } catch (err) {
        summary.errors++;
        Log.error('webhook', 'send_failed', 'Gagal mengirim balasan: ' + err.message, err.details, phone);
      }
    });

    if (typeof result.followUp === 'function') {
      try { result.followUp(); } catch (err2) {
        Log.warn('webhook', 'followup_failed', 'Tugas lanjutan gagal: ' + err2.message, null, phone);
      }
    }
  }
};
