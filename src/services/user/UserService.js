/**
 * User Service: allowlist, data pengguna, dan pengaturan per pengguna.
 *
 * Allowlist berasal dari Script Properties (ALLOWED_NUMBERS + ADMIN_NUMBERS) sehingga tidak ada
 * data nomor di source code. Sheet USERS mencatat pengguna yang pernah memakai bot; admin bisa
 * mengubah kolom `status` menjadi "blocked" untuk memblokir sementara tanpa mengubah allowlist.
 */
var UserService = {
  _normalizeList: function (key) {
    return Config.get(key).map(function (n) { return Utils.normalizePhone(n); }).filter(function (n) { return n; });
  },

  allowedNumbers: function () {
    return this._normalizeList('ALLOWED_NUMBERS').concat(this._normalizeList('ADMIN_NUMBERS'));
  },

  isAdmin: function (phone) {
    return this._normalizeList('ADMIN_NUMBERS').indexOf(phone) !== -1;
  },

  isAllowed: function (phone) {
    return !!phone && this.allowedNumbers().indexOf(phone) !== -1;
  },

  getUser: function (phone) {
    var rows = Db.readAll(SHEETS.USERS);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].phone === phone) return rows[i];
    }
    return null;
  },

  /** Membuat pengguna jika belum ada; memperbarui last_seen dan jumlah pesan. Mengembalikan data pengguna. */
  touch: function (phone, displayName) {
    var self = this;
    return Db.withLock(function () {
      var now = Utils.nowIso();
      var role = self.isAdmin(phone) ? 'admin' : 'user';
      var name = Utils.sanitizeInline(displayName, 60);
      var user = self.getUser(phone);
      if (!user) {
        var created = { phone: phone, display_name: name, role: role, status: 'active', created_at: now, last_seen_at: now, total_messages: 1 };
        var rows = Db.appendObjects(SHEETS.USERS, [created]);
        created._row = rows[0];
        return created;
      }
      var patch = {
        last_seen_at: now,
        total_messages: (parseInt(user.total_messages, 10) || 0) + 1,
        role: role
      };
      if (name && name !== user.display_name) patch.display_name = name;
      Db.updateRow(SHEETS.USERS, user._row, patch);
      Object.keys(patch).forEach(function (k) { user[k] = String(patch[k]); });
      return user;
    });
  },

  // ---------------------------------------------------------------- pengaturan

  _settingsRow: function (phone) {
    var rows = Db.readAll(SHEETS.USER_SETTINGS);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].phone === phone) return rows[i];
    }
    return null;
  },

  /** Pengaturan efektif: nilai pengguna jika ada, jika tidak nilai bawaan dari Config. */
  getSettings: function (phone) {
    var row = this._settingsRow(phone);
    var defaults = {
      persona: Personas.resolve(Config.get('DEFAULT_PERSONA')).id,
      memory_enabled: true,
      context_limit: Config.get('CONTEXT_MAX_MESSAGES')
    };
    if (!row) return defaults;
    return {
      persona: row.persona && Personas.exists(row.persona) ? row.persona.toLowerCase() : defaults.persona,
      memory_enabled: row.memory_enabled === '' ? true : row.memory_enabled !== 'false',
      context_limit: Utils.clampInt(row.context_limit, 2, 50, defaults.context_limit)
    };
  },

  /**
   * Memperbarui pengaturan setelah validasi. patch dapat berisi persona, memory_enabled, context_limit.
   * @return {Object} pengaturan efektif terbaru
   */
  updateSettings: function (phone, patch) {
    var self = this;
    var clean = {};
    if (patch.persona !== undefined) {
      var id = String(patch.persona).toLowerCase().trim();
      if (!Personas.exists(id)) throw new AppError('VALIDATION', 'Persona tidak dikenal: ' + patch.persona);
      clean.persona = id;
    }
    if (patch.memory_enabled !== undefined) {
      clean.memory_enabled = patch.memory_enabled ? 'true' : 'false';
    }
    if (patch.context_limit !== undefined) {
      var n = parseInt(patch.context_limit, 10);
      if (isNaN(n) || n < 2 || n > 50) throw new AppError('VALIDATION', 'Batas konteks harus 2 sampai 50.');
      clean.context_limit = String(n);
    }
    Db.withLock(function () {
      var row = self._settingsRow(phone);
      clean.updated_at = Utils.nowIso();
      if (row) {
        Db.updateRow(SHEETS.USER_SETTINGS, row._row, clean);
      } else {
        var base = { phone: phone, persona: '', memory_enabled: '', context_limit: '', updated_at: clean.updated_at };
        Db.appendObjects(SHEETS.USER_SETTINGS, [Object.assign(base, clean)]);
      }
    });
    return this.getSettings(phone);
  }
};
