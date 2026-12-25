/**
 * Chat Service: INTI logika bisnis MyLife AI, tidak bergantung pada WhatsApp.
 * Klien apa pun (WhatsApp, API JSON, kelak aplikasi Android) cukup memanggil handleMessage().
 *
 * Urutan: nomor valid -> allowlist -> pesan kedaluwarsa -> deduplikasi -> catat pengguna/blokir
 *         -> batas laju -> tipe didukung -> command atau AI.
 */
var ChatService = {
  /**
   * @param {{channel:string, userId:string, messageId?:string, text:string, supported?:boolean,
   *          displayName?:string, timestamp?:(string|number)}} input
   * @return {{status:string, replies:string[], followUp:?Function}}
   *   status: ok | command | unauthorized | blocked | stale | duplicate | rate_limited | ignored | error
   */
  handleMessage: function (input) {
    var result = { status: 'ok', replies: [], followUp: null };
    var phone = Utils.normalizePhone(input && input.userId);
    if (!phone) {
      result.status = 'ignored';
      Log.warn('chat', 'invalid_user', 'ID pengguna tidak valid.');
      return result;
    }
    try {
      if (!UserService.isAllowed(phone)) {
        result.status = 'unauthorized';
        Log.warn('chat', 'unauthorized', 'Nomor tidak terdaftar ditolak.', null, phone);
        if (Config.get('REPLY_TO_UNREGISTERED')) result.replies.push(MSG.UNREGISTERED);
        return result;
      }
      if (this._isStale(input.timestamp)) {
        result.status = 'stale';
        Log.info('chat', 'stale', 'Pesan terlalu lama, diabaikan.', null, phone);
        return result;
      }
      if (input.messageId && !DedupeService.claim((input.channel || 'api') + ':' + input.messageId)) {
        result.status = 'duplicate';
        Log.info('chat', 'duplicate', 'Pesan duplikat diabaikan: ' + input.messageId, null, phone);
        return result;
      }
      var user = UserService.touch(phone, input.displayName);
      if (user.status === 'blocked') {
        result.status = 'blocked';
        Log.info('chat', 'blocked', 'Pengguna diblokir; pesan diabaikan.', null, phone);
        return result;
      }
      var limit = this._checkRate(phone);
      if (!limit.allowed) {
        result.status = 'rate_limited';
        if (limit.notify) result.replies.push(MSG.RATE_LIMITED);
        return result;
      }
      if (input.supported === false) {
        result.replies.push(MSG.UNSUPPORTED);
        return result;
      }
      var text = String(input.text || '').trim();
      if (!text) {
        result.status = 'ignored';
        return result;
      }
      if (CommandService.isCommand(text)) {
        result.status = 'command';
        result.replies = CommandService.execute(text, {
          phone: phone, user: user, isAdmin: UserService.isAdmin(phone), channel: input.channel
        }).replies;
        return result;
      }
      return this._answerWithAi(phone, user, text, input, result);
    } catch (err) {
      return this._failure(err, phone, result);
    }
  },

  _answerWithAi: function (phone, user, rawText, input, result) {
    var started = Date.now();
    var settings = UserService.getSettings(phone);
    var maxInput = Config.get('MAX_INPUT_CHARS');
    var truncated = rawText.length > maxInput;
    var text = truncated ? rawText.slice(0, maxInput) : rawText;

    var context;
    if (settings.memory_enabled) {
      MemoryService.addMessage(phone, 'user', text, input.messageId);
      context = MemoryService.buildContext(phone, settings.context_limit);
    } else {
      context = { summary: '', messages: [] };
    }
    if (!context.messages.length || context.messages[context.messages.length - 1].role !== 'user') {
      context.messages.push({ role: 'user', text: text });
    }

    var ai = GeminiService.generate({
      systemPrompt: Personas.buildSystemPrompt({
        persona: settings.persona, summary: context.summary, displayName: user.display_name
      }),
      messages: context.messages
    });

    if (settings.memory_enabled) MemoryService.addMessage(phone, 'model', ai.text, '');

    var reply = Utils.toWhatsAppFormat(ai.text);
    if (ai.finishReason === 'MAX_TOKENS') reply += MSG.CUT_NOTE;
    if (truncated) reply += MSG.TRUNCATED_NOTE;
    result.replies = [reply];
    if (settings.memory_enabled) {
      result.followUp = function () { MemoryService.maybeSummarize(phone); };
    }
    Log.info('chat', 'answered', 'Jawaban dibuat dalam ' + (Date.now() - started) + ' ms.',
      { model: ai.model, tokens: ai.usage }, phone);
    return result;
  },

  /** Pesan yang sudah lebih tua dari MAX_MESSAGE_AGE_SECONDS dianggap kedaluwarsa. */
  _isStale: function (timestamp) {
    var ts = Number(timestamp);
    if (!ts || isNaN(ts)) return false;
    var ageSeconds = Date.now() / 1000 - ts;
    return ageSeconds > Config.get('MAX_MESSAGE_AGE_SECONDS');
  },

  /** Batas laju per pengguna per menit memakai CacheService. */
  _checkRate: function (phone) {
    var cache = CacheService.getScriptCache();
    var limit = Config.get('RATE_LIMIT_PER_MINUTE');
    var bucket = Math.floor(Date.now() / 60000);
    var key = 'rl_' + phone + '_' + bucket;
    var count = (parseInt(cache.get(key), 10) || 0) + 1;
    cache.put(key, String(count), 120);
    if (count > limit) {
      Log.warn('chat', 'rate_limited', 'Batas pesan per menit terlampaui.', null, phone);
      return { allowed: false, notify: count === limit + 1 };
    }
    return { allowed: true, notify: false };
  },

  _errorReply: function (err) {
    switch (err && err.code) {
      case 'GEMINI_RATE_LIMIT': return MSG.ERR_RATE_LIMIT;
      case 'GEMINI_AUTH':
      case 'CONFIG_MISSING': return MSG.ERR_AUTH;
      case 'GEMINI_BLOCKED': return MSG.ERR_BLOCKED;
      case 'GEMINI_UNAVAILABLE':
      case 'GEMINI_MODEL_NOT_FOUND':
      case 'GEMINI_EMPTY':
      case 'GEMINI_BAD_REQUEST': return MSG.ERR_UNAVAILABLE;
      case 'LOCK_TIMEOUT': return MSG.ERR_BUSY;
      case 'DB_NOT_INITIALIZED':
      case 'DB_OPEN_FAILED':
      case 'DB_SCHEMA_MISMATCH': return MSG.ERR_DB;
      default: return MSG.ERR_GENERIC;
    }
  },

  _failure: function (err, phone, result) {
    var code = (err && err.code) || 'UNEXPECTED';
    Log.error('chat', 'failed', '[' + code + '] ' + ((err && err.message) || err), err && err.details, phone);
    result.status = 'error';
    result.replies = [this._errorReply(err)];
    result.followUp = null;
    return result;
  }
};
