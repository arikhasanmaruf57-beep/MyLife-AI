/**
 * Fungsi bantu umum. Tidak bergantung pada modul lain kecuali Config (untuk kode negara default).
 */
var Utils = {
  nowIso: function () {
    return new Date().toISOString();
  },

  /** Waktu lokal terformat, mis. "Saturday, 19 December 2026 13:35". */
  formatLocal: function (date, timezone) {
    return Utilities.formatDate(date || new Date(), timezone || 'Asia/Jakarta', 'EEEE, d MMMM yyyy HH:mm');
  },

  newId: function (prefix) {
    return (prefix ? prefix + '_' : '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  },

  /**
   * Menormalkan nomor telepon menjadi format digit saja (E.164 tanpa "+").
   * "0812-3456-7890" -> "6281234567890" (jika kode negara 62), "+62 812 3456 7890" -> "6281234567890".
   * Mengembalikan null jika tidak valid (kurang dari 8 atau lebih dari 15 digit).
   */
  normalizePhone: function (raw, countryCode) {
    if (raw === null || raw === undefined) return null;
    var digits = String(raw).replace(/\D+/g, '');
    if (!digits) return null;
    if (digits.indexOf('00') === 0) {
      digits = digits.slice(2);
    } else if (digits.charAt(0) === '0') {
      var cc = countryCode !== undefined ? countryCode : Config.get('DEFAULT_COUNTRY_CODE');
      if (!cc) return null;
      digits = String(cc).replace(/\D+/g, '') + digits.slice(1);
    }
    if (digits.length < 8 || digits.length > 15) return null;
    return digits;
  },

  /** 6281234567890 -> 6281****890 (untuk log). */
  maskPhone: function (phone) {
    var p = String(phone || '');
    if (p.length <= 7) return p ? '***' : '';
    return p.slice(0, 4) + '****' + p.slice(-3);
  },

  /** Perbandingan string waktu-konstan (untuk token/secret). */
  constantTimeEquals: function (a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
    var diff = a.length ^ b.length;
    var len = Math.max(a.length, b.length);
    for (var i = 0; i < len; i++) {
      diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    }
    return diff === 0;
  },

  truncate: function (text, max, suffix) {
    var s = String(text === null || text === undefined ? '' : text);
    if (s.length <= max) return s;
    var tail = suffix === undefined ? '...' : suffix;
    return s.slice(0, Math.max(0, max - tail.length)) + tail;
  },

  /** Membersihkan teks pendek (mis. nama tampilan): hapus karakter kontrol & newline. */
  sanitizeInline: function (text, max) {
    return Utils.truncate(String(text || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(), max || 60, '');
  },

  parseJson: function (text, fallback) {
    try {
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  },

  clampInt: function (value, min, max, fallback) {
    var n = parseInt(value, 10);
    if (isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  },

  estimateTokens: function (text) {
    return Math.ceil(String(text || '').length / 4);
  },

  /** Mengganti setiap nilai rahasia yang muncul di teks dengan [REDACTED]. */
  redact: function (text, secrets) {
    var out = String(text === null || text === undefined ? '' : text);
    (secrets || []).forEach(function (s) {
      if (s && String(s).length >= 6) out = out.split(String(s)).join('[REDACTED]');
    });
    return out;
  },

  /** Memecah teks panjang menjadi beberapa pesan (batas WhatsApp 4096 karakter). */
  splitMessage: function (text, max) {
    var limit = max || 3800;
    var rest = String(text || '').trim();
    var out = [];
    while (rest.length > limit) {
      var cut = rest.lastIndexOf('\n\n', limit);
      if (cut < limit * 0.5) cut = rest.lastIndexOf('\n', limit);
      if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit);
      if (cut < limit * 0.5) cut = limit;
      var piece = rest.slice(0, cut).trim();
      if (piece) out.push(piece);
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
    return out;
  },

  /** Mengubah markdown umum dari AI menjadi format WhatsApp (tanpa menyentuh blok kode). */
  toWhatsAppFormat: function (text) {
    var parts = String(text || '').split('```');
    for (var i = 0; i < parts.length; i += 2) {
      parts[i] = parts[i]
        .replace(/^(\s*)[*\u2022]\s+/gm, '$1- ')
        .replace(/\*\*(.+?)\*\*/g, '*$1*')
        .replace(/^#{1,6}\s+(.+)$/gm, function (m, title) {
          return '*' + title.replace(/\*+/g, '').trim() + '*';
        })
        .replace(/~~(.+?)~~/g, '~$1~');
    }
    return parts.join('```').trim();
  }
};
