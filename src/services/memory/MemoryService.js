/**
 * Memory Service: riwayat percakapan, ringkasan, dan pengelolaan memori per pengguna.
 *
 * Isolasi data: setiap baris CHAT_HISTORY dan CONVERSATIONS membawa kolom `phone`, dan SEMUA
 * pembacaan menyaring berdasarkan nomor pengguna yang sedang aktif. Tidak ada fungsi yang
 * mengembalikan data lintas pengguna.
 *
 * Konsep:
 * - Satu pengguna punya satu percakapan "active" pada satu waktu. /reset mengarsipkannya dan membuat yang baru.
 * - Setiap pesan punya nomor urut `seq` dalam percakapannya.
 * - Saat pesan yang belum diringkas banyak, pesan lama diringkas Gemini ke kolom `summary`,
 *   `summarized_seq` dimajukan, dan baris lama dihapus agar sheet tidak membengkak.
 */
var MemoryService = {
  TAIL_SCAN: 800,

  _toConversation: function (row) {
    return {
      conversation_id: row.conversation_id,
      phone: row.phone,
      status: row.status,
      summary: row.summary,
      summarized_seq: parseInt(row.summarized_seq, 10) || 0,
      last_seq: parseInt(row.last_seq, 10) || 0,
      message_count: parseInt(row.message_count, 10) || 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
      _row: row._row
    };
  },

  _conversationsOf: function (phone) {
    var self = this;
    return Db.readAll(SHEETS.CONVERSATIONS)
      .filter(function (r) { return r.phone === phone; })
      .map(function (r) { return self._toConversation(r); });
  },

  /** Percakapan aktif milik pengguna, atau null. */
  getActiveConversation: function (phone) {
    var active = this._conversationsOf(phone).filter(function (c) { return c.status === 'active'; });
    return active.length ? active[active.length - 1] : null;
  },

  _ensureActive: function (phone) {
    var conv = this.getActiveConversation(phone);
    if (conv) return conv;
    var now = Utils.nowIso();
    var fresh = {
      conversation_id: Utils.newId('c'), phone: phone, status: 'active', summary: '',
      summarized_seq: 0, last_seq: 0, message_count: 0, created_at: now, updated_at: now
    };
    var rows = Db.appendObjects(SHEETS.CONVERSATIONS, [fresh]);
    return this._toConversation(Object.assign({ _row: rows[0] }, fresh));
  },

  /** Menyimpan satu pesan. role: "user" atau "model". */
  addMessage: function (phone, role, content, messageId) {
    var self = this;
    if (role !== 'user' && role !== 'model') throw new AppError('VALIDATION', 'Role tidak valid: ' + role);
    if (!phone) throw new AppError('VALIDATION', 'Nomor pengguna kosong.');
    return Db.withLock(function () {
      var conv = self._ensureActive(phone);
      var seq = conv.last_seq + 1;
      var now = Utils.nowIso();
      Db.appendObjects(SHEETS.CHAT_HISTORY, [{
        id: Utils.newId('m'), conversation_id: conv.conversation_id, phone: phone, seq: seq, role: role,
        content: Utils.truncate(content, 20000, ''), message_id: messageId || '', created_at: now
      }]);
      Db.updateRow(SHEETS.CONVERSATIONS, conv._row, { last_seq: seq, message_count: conv.message_count + 1, updated_at: now });
      return { conversation_id: conv.conversation_id, seq: seq };
    });
  },

  /** Baris riwayat percakapan (setelah titik ringkasan), urut naik berdasarkan seq. Hanya milik `phone`. */
  _historyRows: function (conv) {
    return Db.readTail(SHEETS.CHAT_HISTORY, this.TAIL_SCAN)
      .filter(function (r) { return r.phone === conv.phone && r.conversation_id === conv.conversation_id; })
      .map(function (r) { return { seq: parseInt(r.seq, 10) || 0, role: r.role, content: r.content, _row: r._row }; })
      .filter(function (r) { return r.seq > conv.summarized_seq; })
      .sort(function (a, b) { return a.seq - b.seq; });
  },

  /**
   * Menyusun konteks untuk Gemini: ringkasan + pesan terakhir (dibatasi jumlah dan total karakter).
   * Hasil: {summary, messages:[{role, text}], conversation}. Pesan berurutan dengan role sama digabung
   * dan pesan pertama selalu "user".
   */
  buildContext: function (phone, limit) {
    var conv = this.getActiveConversation(phone);
    if (!conv) return { summary: '', messages: [], conversation: null };
    var rows = this._historyRows(conv).slice(-Math.max(1, limit));
    var budget = Config.get('CONTEXT_MAX_CHARS');
    var kept = [];
    var used = 0;
    for (var i = rows.length - 1; i >= 0; i--) {
      var len = rows[i].content.length;
      if (kept.length > 0 && used + len > budget) break;
      kept.unshift({ role: rows[i].role, text: Utils.truncate(rows[i].content, budget, '') });
      used += len;
    }
    var merged = [];
    kept.forEach(function (m) {
      var prev = merged[merged.length - 1];
      if (prev && prev.role === m.role) prev.text += '\n' + m.text;
      else merged.push({ role: m.role, text: m.text });
    });
    while (merged.length && merged[0].role !== 'user') merged.shift();
    return { summary: conv.summary, messages: merged, conversation: conv };
  },

  getStats: function (phone) {
    var convs = this._conversationsOf(phone);
    var active = convs.filter(function (c) { return c.status === 'active'; }).pop() || null;
    var inContext = active ? this._historyRows(active).length : 0;
    return {
      hasConversation: !!active,
      messagesInContext: inContext,
      totalMessages: active ? active.message_count : 0,
      hasSummary: !!(active && active.summary),
      summaryChars: active ? active.summary.length : 0,
      archivedConversations: convs.filter(function (c) { return c.status === 'archived'; }).length
    };
  },

  getSummary: function (phone) {
    var conv = this.getActiveConversation(phone);
    return conv ? conv.summary : '';
  },

  /** /reset: arsipkan percakapan aktif; pesan berikutnya memulai percakapan baru tanpa konteks lama. */
  reset: function (phone) {
    var self = this;
    return Db.withLock(function () {
      var conv = self.getActiveConversation(phone);
      if (!conv) return { archived: false };
      Db.updateRow(SHEETS.CONVERSATIONS, conv._row, { status: 'archived', updated_at: Utils.nowIso() });
      return { archived: true };
    });
  },

  /** /clear: hapus PERMANEN seluruh riwayat dan ringkasan milik pengguna ini. */
  clear: function (phone) {
    return Db.withLock(function () {
      var history = Db.readAll(SHEETS.CHAT_HISTORY).filter(function (r) { return r.phone === phone; });
      var convs = Db.readAll(SHEETS.CONVERSATIONS).filter(function (r) { return r.phone === phone; });
      var deletedMessages = Db.deleteRows(SHEETS.CHAT_HISTORY, history.map(function (r) { return r._row; }));
      var deletedConversations = Db.deleteRows(SHEETS.CONVERSATIONS, convs.map(function (r) { return r._row; }));
      return { messages: deletedMessages, conversations: deletedConversations };
    });
  },

  /**
   * Meringkas pesan lama jika sudah melewati SUMMARY_TRIGGER_MESSAGES.
   * Dipanggil SETELAH balasan terkirim; kegagalan hanya dicatat dan tidak mengganggu pengguna.
   * @return {boolean} true jika ringkasan dibuat
   */
  maybeSummarize: function (phone) {
    var conv = this.getActiveConversation(phone);
    if (!conv) return false;
    var trigger = Config.get('SUMMARY_TRIGGER_MESSAGES');
    var keep = Config.get('SUMMARY_KEEP_RECENT');
    if (conv.last_seq - conv.summarized_seq < trigger) return false;

    var rows = this._historyRows(conv);
    var old = rows.slice(0, Math.max(0, rows.length - keep));
    if (!old.length) return false;

    var transcript = old.map(function (r) {
      return (r.role === 'user' ? 'Pengguna: ' : 'Asisten: ') + Utils.truncate(r.content, 800);
    }).join('\n');
    transcript = Utils.truncate(transcript, 14000, '');

    var summary;
    try {
      summary = GeminiService.summarize(conv.summary, transcript, Config.get('SUMMARY_MAX_CHARS'));
    } catch (e) {
      Log.warn('memory', 'summarize_failed', 'Gagal membuat ringkasan: ' + e.message, null, phone);
      return false;
    }
    var upto = old[old.length - 1].seq;

    return Db.withLock(function () {
      var fresh = MemoryService.getActiveConversation(phone);
      if (!fresh || fresh.conversation_id !== conv.conversation_id) return false;
      Db.updateRow(SHEETS.CONVERSATIONS, fresh._row, {
        summary: Utils.truncate(summary, Config.get('SUMMARY_MAX_CHARS'), ''),
        summarized_seq: upto,
        updated_at: Utils.nowIso()
      });
      var stale = Db.readTail(SHEETS.CHAT_HISTORY, MemoryService.TAIL_SCAN).filter(function (r) {
        return r.phone === phone && r.conversation_id === conv.conversation_id && (parseInt(r.seq, 10) || 0) <= upto;
      });
      Db.deleteRows(SHEETS.CHAT_HISTORY, stale.map(function (r) { return r._row; }));
      Log.info('memory', 'summarized', 'Ringkasan dibuat (' + stale.length + ' pesan diringkas).', null, phone);
      return true;
    });
  }
};
