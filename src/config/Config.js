/**
 * Configuration Service.
 * Semua pengaturan dibaca dari Script Properties (Apps Script > Project Settings > Script Properties).
 * Daftar lengkap pengaturan ada di CONFIG_SPEC (Constants.js). Secret TIDAK PERNAH ada di source code.
 */
var Config = {
  _cache: null,

  /** Hapus cache (dipakai setelah properti diubah dan di pengujian). */
  reset: function () {
    this._cache = null;
  },

  _raw: function () {
    if (!this._cache) {
      this._cache = PropertiesService.getScriptProperties().getProperties() || {};
    }
    return this._cache;
  },

  spec: function (key) {
    for (var i = 0; i < CONFIG_SPEC.length; i++) {
      if (CONFIG_SPEC[i].key === key) return CONFIG_SPEC[i];
    }
    throw new AppError('CONFIG_UNKNOWN_KEY', 'Pengaturan tidak dikenal: ' + key);
  },

  isSet: function (key) {
    var v = this._raw()[key];
    return v !== undefined && v !== null && String(v).trim() !== '';
  },

  /** Mengambil nilai bertipe sesuai CONFIG_SPEC; memakai nilai bawaan jika kosong/tidak valid. */
  get: function (key) {
    var spec = this.spec(key);
    if (!this.isSet(key)) return spec.type === 'list' ? spec.def.slice() : spec.def;
    return this._parse(spec, String(this._raw()[key]).trim());
  },

  _parse: function (spec, raw) {
    var n;
    switch (spec.type) {
      case 'int':
        n = parseInt(raw, 10);
        if (isNaN(n)) return spec.def;
        break;
      case 'float':
        n = parseFloat(raw);
        if (isNaN(n)) return spec.def;
        break;
      case 'bool':
        return /^(true|1|yes|ya|on)$/i.test(raw);
      case 'list':
        return raw.split(/[,;\n]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s; });
      default:
        if (spec.normalize === 'lower') raw = raw.toLowerCase();
        if (spec.normalize === 'upper') raw = raw.toUpperCase();
        if (spec.oneOf && spec.oneOf.indexOf(raw) === -1) return spec.def;
        return raw;
    }
    if (spec.min !== undefined && n < spec.min) n = spec.min;
    if (spec.max !== undefined && n > spec.max) n = spec.max;
    return n;
  },

  /** Menyimpan satu properti (hanya key yang dikenal). */
  set: function (key, value) {
    this.spec(key);
    PropertiesService.getScriptProperties().setProperty(key, String(value));
    this.reset();
  },

  /** Nilai semua secret yang sedang terpasang (untuk redaksi log). Jangan pernah dicatat. */
  secretValues: function () {
    var self = this;
    return CONFIG_SPEC.filter(function (s) { return s.secret; })
      .map(function (s) { return String(self._raw()[s.key] || ''); })
      .filter(function (v) { return v; });
  },

  /** Ringkasan aman (tanpa nilai secret) untuk ditampilkan ke admin. */
  status: function () {
    var self = this;
    return CONFIG_SPEC.map(function (s) {
      var isSet = self.isSet(s.key);
      var shown = '';
      if (s.secret) shown = isSet ? '(terisi, disembunyikan)' : '(kosong)';
      else if (s.type === 'list') shown = isSet ? self.get(s.key).length + ' nomor' : '(kosong)';
      else shown = isSet ? String(self.get(s.key)) : '(bawaan: ' + String(s.def) + ')';
      return { key: s.key, required: !!s.required, set: isSet, secret: !!s.secret, value: shown };
    });
  },

  /** Memeriksa konfigurasi. errors = harus diperbaiki; warnings = sebaiknya diperbaiki. */
  validate: function () {
    var self = this;
    var errors = [];
    var warnings = [];

    CONFIG_SPEC.forEach(function (s) {
      if (s.required && !self.isSet(s.key)) errors.push('Properti wajib belum diisi: ' + s.key);
      if (s.oneOf && self.isSet(s.key)) {
        var raw = String(self._raw()[s.key]).trim();
        var cmp = s.normalize === 'upper' ? raw.toUpperCase() : raw.toLowerCase();
        if (s.oneOf.indexOf(cmp) === -1) {
          warnings.push(s.key + ' bernilai tidak valid ("' + raw + '"); memakai bawaan "' + s.def + '".');
        }
      }
    });

    if (this.get('WEBHOOK_MODE') === 'proxy') {
      var shared = this.get('PROXY_SHARED_SECRET');
      if (!shared) errors.push('WEBHOOK_MODE=proxy memerlukan PROXY_SHARED_SECRET.');
      else if (shared.length < 24) warnings.push('PROXY_SHARED_SECRET sebaiknya minimal 24 karakter.');
    } else {
      warnings.push('WEBHOOK_MODE=direct: tanda tangan webhook Meta TIDAK diverifikasi. Gunakan hanya untuk uji coba.');
    }

    var verify = this.get('WHATSAPP_VERIFY_TOKEN');
    if (verify && verify.length < 16) warnings.push('WHATSAPP_VERIFY_TOKEN sebaiknya minimal 16 karakter.');

    if (this.isSet('ALLOWED_NUMBERS')) {
      var valid = this.get('ALLOWED_NUMBERS').map(function (n) { return Utils.normalizePhone(n); }).filter(function (n) { return n; });
      if (valid.length === 0) errors.push('ALLOWED_NUMBERS tidak berisi nomor yang valid.');
    }

    if (this.get('SUMMARY_KEEP_RECENT') >= this.get('SUMMARY_TRIGGER_MESSAGES')) {
      errors.push('SUMMARY_KEEP_RECENT harus lebih kecil dari SUMMARY_TRIGGER_MESSAGES.');
    }
    if (this.get('API_ENABLED')) {
      var apiKey = this.get('API_KEY');
      if (!apiKey) errors.push('API_ENABLED=true memerlukan API_KEY.');
      else if (apiKey.length < 24) warnings.push('API_KEY sebaiknya minimal 24 karakter.');
    }
    if (this.isSet('CUSTOM_PERSONAS_JSON') && Personas.custom().length === 0) {
      warnings.push('CUSTOM_PERSONAS_JSON tidak berisi persona yang valid dan diabaikan.');
    }
    if (!Personas.exists(this.get('DEFAULT_PERSONA'))) {
      warnings.push('DEFAULT_PERSONA tidak dikenal; memakai "ramah".');
    }
    if (!this.isSet('SPREADSHEET_ID')) {
      warnings.push('SPREADSHEET_ID belum ada. Jalankan initializeDatabase() terlebih dahulu.');
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }
};
