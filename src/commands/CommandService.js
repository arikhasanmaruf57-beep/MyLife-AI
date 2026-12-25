/**
 * Command Service: perintah yang diawali "/" (/start, /help, /reset, /clear, /memory, /status, /about, /persona).
 * Menambah perintah baru = menambah satu entri di REGISTRY; tidak perlu mengubah ChatService.
 */
var CommandService = {
  /** Teks diperlakukan sebagai command jika berbentuk "/kata" (opsional diikuti argumen). */
  isCommand: function (text) {
    return /^\/[a-zA-Z]+(\s|$)/.test(String(text || '').trim());
  },

  parse: function (text) {
    var m = String(text).trim().match(/^\/([a-zA-Z]+)(?:\s+([\s\S]*))?$/);
    if (!m) return null;
    var rest = (m[2] || '').trim();
    return { name: m[1].toLowerCase(), args: rest ? rest.split(/\s+/) : [] };
  },

  /** @return {{replies:string[]}} */
  execute: function (text, ctx) {
    var parsed = this.parse(text);
    var entry = parsed && this.REGISTRY[parsed.name];
    if (!entry) return { replies: [MSG.UNKNOWN_COMMAND] };
    return { replies: [entry.handler(ctx, parsed.args)] };
  },

  /** Daftar command untuk /help (command khusus admin hanya tampil untuk admin). */
  describe: function (isAdmin) {
    var registry = this.REGISTRY;
    return Object.keys(registry)
      .filter(function (name) { return !registry[name].adminOnly || isAdmin; })
      .map(function (name) { return '- ' + registry[name].usage + ' : ' + registry[name].description; });
  },

  REGISTRY: {
    start: {
      usage: '/start', description: 'Perkenalan dan cara memakai bot',
      handler: function (ctx) {
        var name = ctx.user && ctx.user.display_name ? ', ' + ctx.user.display_name : '';
        return 'Halo' + name + '! Saya *' + APP.NAME + '*, asisten AI pribadimu di WhatsApp.\n\n' +
          'Tanyakan apa saja: belajar, pekerjaan, pemrograman, menulis, atau sekadar ngobrol. ' +
          'Saya mengerti Bahasa Indonesia dan English, dan mengingat percakapan kita.\n\n' +
          'Ketik */help* untuk melihat semua perintah.';
      }
    },

    help: {
      usage: '/help', description: 'Daftar perintah',
      handler: function (ctx) {
        return '*Perintah ' + APP.NAME + '*\n' + CommandService.describe(ctx.isAdmin).join('\n') +
          '\n\nCukup ketik pesan biasa untuk bertanya kepada AI.';
      }
    },

    reset: {
      usage: '/reset', description: 'Mulai percakapan baru (konteks lama dilupakan)',
      handler: function (ctx) {
        var r = MemoryService.reset(ctx.phone);
        return r.archived
          ? 'Percakapan baru dimulai. Saya tidak lagi memakai konteks percakapan sebelumnya. ' +
            'Untuk menghapus data tersimpan secara permanen, gunakan /clear.'
          : 'Belum ada percakapan aktif. Silakan mulai bertanya!';
      }
    },

    clear: {
      usage: '/clear', description: 'Hapus PERMANEN seluruh riwayat & ringkasan (perlu konfirmasi)',
      handler: function (ctx, args) {
        if (String(args[0] || '').toLowerCase() !== 'ya') {
          return '*Peringatan:* /clear menghapus PERMANEN seluruh riwayat dan ringkasan memorimu. ' +
            'Tindakan ini tidak bisa dibatalkan.\n\nKetik */clear ya* untuk melanjutkan.';
        }
        var r = MemoryService.clear(ctx.phone);
        return 'Selesai. ' + r.messages + ' pesan dan ' + r.conversations + ' percakapan telah dihapus.';
      }
    },

    memory: {
      usage: '/memory [on|off|limit N|summary]', description: 'Lihat dan atur memori percakapan',
      handler: function (ctx, args) {
        var sub = String(args[0] || '').toLowerCase();
        if (sub === 'on' || sub === 'off') {
          UserService.updateSettings(ctx.phone, { memory_enabled: sub === 'on' });
          return sub === 'on'
            ? 'Memori *diaktifkan*. Percakapan akan disimpan dan dipakai sebagai konteks.'
            : 'Memori *dimatikan*. Pesan baru tidak disimpan dan tidak memakai konteks. Data lama tetap ada (hapus dengan /clear).';
        }
        if (sub === 'limit') {
          var n = parseInt(args[1], 10);
          if (isNaN(n) || n < 2 || n > 50) return 'Gunakan: */memory limit <angka 2-50>*, contoh */memory limit 20*.';
          UserService.updateSettings(ctx.phone, { context_limit: n });
          return 'Batas konteks diatur ke *' + n + '* pesan terakhir.';
        }
        if (sub === 'summary') {
          var summary = MemoryService.getSummary(ctx.phone);
          return summary ? '*Ringkasan memori*\n' + summary : 'Belum ada ringkasan. Ringkasan dibuat otomatis saat percakapan sudah panjang.';
        }
        if (sub) return 'Perintah tidak dikenal. Gunakan: /memory, /memory on, /memory off, /memory limit N, /memory summary.';
        var s = MemoryService.getStats(ctx.phone);
        var settings = UserService.getSettings(ctx.phone);
        return '*Memori kamu*\n' +
          '- Status: ' + (settings.memory_enabled ? 'aktif' : 'nonaktif') + '\n' +
          '- Pesan dalam konteks: ' + s.messagesInContext + ' (batas ' + settings.context_limit + ')\n' +
          '- Total pesan percakapan ini: ' + s.totalMessages + '\n' +
          '- Ringkasan: ' + (s.hasSummary ? 'ada (' + s.summaryChars + ' karakter)' : 'belum ada') + '\n' +
          '- Percakapan diarsipkan: ' + s.archivedConversations + '\n\n' +
          'Atur: /memory on | off | limit N | summary\nHapus: /reset (lupakan konteks) atau /clear (hapus permanen)';
      }
    },

    persona: {
      usage: '/persona [nama]', description: 'Lihat atau ganti gaya bicara AI',
      handler: function (ctx, args) {
        var list = Personas.all();
        var current = UserService.getSettings(ctx.phone).persona;
        if (!args.length) {
          return '*Gaya bicara* (aktif: ' + Personas.resolve(current).label + ')\n' +
            list.map(function (p) { return '- ' + p.id + ' : ' + p.description; }).join('\n') +
            '\n\nGanti dengan */persona <nama>*, contoh */persona santai*.';
        }
        var wanted = args[0].toLowerCase();
        if (!Personas.exists(wanted)) {
          return 'Persona "' + Utils.sanitizeInline(args[0], 20) + '" tidak ada. Pilihan: ' +
            list.map(function (p) { return p.id; }).join(', ') + '.';
        }
        UserService.updateSettings(ctx.phone, { persona: wanted });
        return 'Gaya bicara diganti ke *' + Personas.get(wanted).label + '*.';
      }
    },

    status: {
      usage: '/status', description: 'Status bot dan pengaturanmu',
      handler: function (ctx) {
        var settings = UserService.getSettings(ctx.phone);
        var lines = [
          '*Status ' + APP.NAME + '* v' + APP.VERSION,
          '- Persona: ' + Personas.resolve(settings.persona).label,
          '- Memori: ' + (settings.memory_enabled ? 'aktif' : 'nonaktif') + ' (batas ' + settings.context_limit + ' pesan)',
          '- Waktu server: ' + Utils.formatLocal(new Date(), Config.get('TIMEZONE'))
        ];
        if (ctx.isAdmin) {
          var db = Db.verify();
          lines.push('- [admin] Model AI: ' + Config.get('GEMINI_MODEL'));
          lines.push('- [admin] Database: ' + (db.ok ? 'OK' : 'MASALAH: ' + db.problems.join('; ')));
          lines.push('- [admin] Mode webhook: ' + Config.get('WEBHOOK_MODE') +
            (Config.get('WEBHOOK_MODE') === 'proxy' ? ' (signature diverifikasi di proxy)' : ' (TIDAK terverifikasi)'));
          lines.push('- [admin] Nomor diizinkan: ' + UserService.allowedNumbers().length);
        }
        return lines.join('\n');
      }
    },

    about: {
      usage: '/about', description: 'Tentang MyLife AI',
      handler: function () {
        return '*' + APP.NAME + '* v' + APP.VERSION + '\n' + APP.TAGLINE + '.\n\n' +
          'Ditenagai Google Gemini, berjalan di Google Apps Script dengan Google Sheets sebagai database, ' +
          'dan terhubung lewat WhatsApp Cloud API resmi.\n\n' +
          '*Privasi:* percakapan disimpan di Google Sheets milik admin bot. Gunakan /clear untuk menghapus datamu. ' +
          'Jawaban AI bisa keliru, jadi periksa kembali hal penting.';
      }
    }
  }
};
