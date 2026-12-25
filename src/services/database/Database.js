/**
 * Database Service: lapisan akses Google Sheets.
 *
 * - Semua sel ditulis sebagai TEKS (format "@") sehingga nomor telepon tidak berubah jadi angka
 *   dan isi pesan yang diawali "=", "+", "-", atau "@" tidak diperlakukan sebagai rumus.
 * - Penulisan memakai LockService agar dua pesan yang datang bersamaan tidak saling menimpa.
 * - Nomor baris hanya valid selama kunci yang sama dipegang; baca-lalu-ubah harus di dalam withLock().
 */
var Db = {
  _ss: null,
  _sheets: {},
  _lockDepth: 0,
  CELL_LIMIT: 49000,

  reset: function () {
    this._ss = null;
    this._sheets = {};
    this._lockDepth = 0;
  },

  // ---------------------------------------------------------------- koneksi

  getSpreadsheet: function () {
    if (this._ss) return this._ss;
    var id = Config.get('SPREADSHEET_ID');
    if (!id) {
      throw new AppError('DB_NOT_INITIALIZED', 'SPREADSHEET_ID belum diatur. Jalankan initializeDatabase() terlebih dahulu.');
    }
    try {
      this._ss = SpreadsheetApp.openById(id);
    } catch (e) {
      throw new AppError('DB_OPEN_FAILED', 'Tidak dapat membuka Google Sheets database.', String((e && e.message) || e));
    }
    return this._ss;
  },

  getSheet: function (name) {
    if (!SCHEMA[name]) throw new AppError('DB_UNKNOWN_SHEET', 'Sheet tidak dikenal: ' + name);
    if (this._sheets[name]) return this._sheets[name];
    var sheet = this.getSpreadsheet().getSheetByName(name);
    if (!sheet) {
      throw new AppError('DB_NOT_INITIALIZED', 'Sheet ' + name + ' tidak ditemukan. Jalankan initializeDatabase().');
    }
    this._sheets[name] = sheet;
    return sheet;
  },

  // ---------------------------------------------------------------- inisialisasi

  /**
   * Membuat Google Sheets (jika belum ada) beserta 5 sheet dan header-nya. Aman dijalankan berulang.
   * Tidak pernah menimpa data; jika header tidak cocok, berhenti dengan error DB_SCHEMA_MISMATCH.
   */
  initialize: function () {
    var report = { spreadsheetId: '', url: '', spreadsheetCreated: false, sheetsCreated: [], sheetsOk: [] };
    var ss;
    var existingId = Config.get('SPREADSHEET_ID');
    if (existingId) {
      ss = SpreadsheetApp.openById(existingId);
    } else {
      ss = SpreadsheetApp.create('MyLife AI Database');
      Config.set('SPREADSHEET_ID', ss.getId());
      report.spreadsheetCreated = true;
    }
    this.reset();
    this._ss = ss;
    var defaultSheets = report.spreadsheetCreated ? ss.getSheets() : [];

    Object.keys(SCHEMA).forEach(function (name) {
      var headers = SCHEMA[name];
      var sheet = ss.getSheetByName(name);
      var isNew = false;
      if (!sheet) {
        sheet = ss.insertSheet(name);
        isNew = true;
      }
      if (sheet.getLastRow() === 0) {
        var headerRange = sheet.getRange(1, 1, 1, headers.length);
        headerRange.setNumberFormat('@');
        headerRange.setValues([headers]);
        isNew = true;
      } else {
        var current = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
        if (current.join('|') !== headers.join('|')) {
          throw new AppError('DB_SCHEMA_MISMATCH',
            'Header sheet ' + name + ' tidak sesuai. Diharapkan: ' + headers.join(', ') + '. Ditemukan: ' + current.join(', '));
        }
      }
      sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
      sheet.setFrozenRows(1);
      (isNew ? report.sheetsCreated : report.sheetsOk).push(name);
    });

    // Hapus sheet bawaan kosong ("Sheet1"/"Lembar1") hanya pada spreadsheet yang baru kita buat.
    defaultSheets.forEach(function (s) {
      if (!SCHEMA[s.getName()] && s.getLastRow() === 0) ss.deleteSheet(s);
    });

    report.spreadsheetId = ss.getId();
    report.url = ss.getUrl();
    return report;
  },

  /** Memeriksa semua sheet ada dan headernya cocok. Tidak mengubah apa pun. */
  verify: function () {
    var problems = [];
    var ss;
    try {
      ss = this.getSpreadsheet();
    } catch (e) {
      return { ok: false, problems: [e.message] };
    }
    Object.keys(SCHEMA).forEach(function (name) {
      var sheet = ss.getSheetByName(name);
      if (!sheet) { problems.push('Sheet hilang: ' + name); return; }
      var headers = SCHEMA[name];
      var current = sheet.getLastRow() === 0 ? [] : sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
      if (current.join('|') !== headers.join('|')) problems.push('Header tidak cocok: ' + name);
    });
    return { ok: problems.length === 0, problems: problems };
  },

  // ---------------------------------------------------------------- kunci

  /** Menjalankan fn dengan kunci skrip. Melempar LOCK_TIMEOUT jika gagal. Aman dipanggil bersarang. */
  withLock: function (fn, timeoutMs) {
    if (this._lockDepth > 0) return fn();
    var lock = LockService.getScriptLock();
    var got = false;
    try { got = lock.tryLock(timeoutMs || 15000); } catch { got = false; }
    if (!got) throw new AppError('LOCK_TIMEOUT', 'Tidak dapat memperoleh kunci database.');
    this._lockDepth = 1;
    try {
      return fn();
    } finally {
      this._lockDepth = 0;
      try { lock.releaseLock(); } catch { /* diabaikan */ }
    }
  },

  /** Seperti withLock tetapi tidak melempar: fn(gotLock) dipanggil walau kunci gagal didapat. */
  tryLock: function (fn, timeoutMs) {
    if (this._lockDepth > 0) return fn(true);
    var lock = LockService.getScriptLock();
    var got = false;
    try { got = lock.tryLock(timeoutMs || 10000); } catch { got = false; }
    if (got) this._lockDepth = 1;
    try {
      return fn(got);
    } finally {
      if (got) {
        this._lockDepth = 0;
        try { lock.releaseLock(); } catch { /* diabaikan */ }
      }
    }
  },

  // ---------------------------------------------------------------- baca

  _toObject: function (headers, values, rowNumber) {
    var obj = { _row: rowNumber };
    for (var i = 0; i < headers.length; i++) {
      var v = values[i];
      obj[headers[i]] = v === null || v === undefined ? '' : String(v);
    }
    return obj;
  },

  _read: function (name, startRow, count) {
    var headers = SCHEMA[name];
    var values = this.getSheet(name).getRange(startRow, 1, count, headers.length).getValues();
    var out = [];
    for (var i = 0; i < values.length; i++) out.push(this._toObject(headers, values[i], startRow + i));
    return out;
  },

  /** Semua baris data (tanpa header) sebagai objek, masing-masing punya `_row`. */
  readAll: function (name) {
    var last = this.getSheet(name).getLastRow();
    if (last < 2) return [];
    return this._read(name, 2, last - 1);
  },

  /** Hanya `n` baris terakhir (jauh lebih cepat untuk sheet besar). */
  readTail: function (name, n) {
    var last = this.getSheet(name).getLastRow();
    if (last < 2) return [];
    var start = Math.max(2, last - n + 1);
    return this._read(name, start, last - start + 1);
  },

  // ---------------------------------------------------------------- tulis

  _cell: function (value) {
    if (value === null || value === undefined) return '';
    var s = String(value);
    return s.length > this.CELL_LIMIT ? s.slice(0, this.CELL_LIMIT) : s;
  },

  /** Menambah baris. Mengembalikan array nomor baris yang ditulis. */
  appendObjects: function (name, objects) {
    var self = this;
    if (!objects || !objects.length) return [];
    return this.withLock(function () {
      var headers = SCHEMA[name];
      var sheet = self.getSheet(name);
      var rows = objects.map(function (obj) {
        return headers.map(function (h) { return self._cell(obj[h]); });
      });
      var start = sheet.getLastRow() + 1;
      var needed = start + rows.length - 1;
      if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
      var range = sheet.getRange(start, 1, rows.length, headers.length);
      range.setNumberFormat('@');
      range.setValues(rows);
      var numbers = [];
      for (var i = 0; i < rows.length; i++) numbers.push(start + i);
      return numbers;
    });
  },

  /** Mengubah sebagian kolom pada satu baris. */
  updateRow: function (name, rowNumber, patch) {
    var self = this;
    if (!(rowNumber >= 2)) throw new AppError('VALIDATION', 'Nomor baris tidak valid.');
    this.withLock(function () {
      var headers = SCHEMA[name];
      var range = self.getSheet(name).getRange(rowNumber, 1, 1, headers.length);
      var values = range.getValues()[0];
      Object.keys(patch).forEach(function (key) {
        var idx = headers.indexOf(key);
        if (idx === -1) throw new AppError('VALIDATION', 'Kolom tidak dikenal di ' + name + ': ' + key);
        values[idx] = self._cell(patch[key]);
      });
      range.setNumberFormat('@');
      range.setValues([values]);
    });
  },

  /** Menghapus baris berdasarkan nomor (dikelompokkan agar efisien, dihapus dari bawah). */
  deleteRows: function (name, rowNumbers) {
    var self = this;
    if (!rowNumbers || !rowNumbers.length) return 0;
    return this.withLock(function () {
      var sheet = self.getSheet(name);
      var rows = rowNumbers.filter(function (r) { return r >= 2; }).sort(function (a, b) { return b - a; });
      var i = 0;
      var deleted = 0;
      while (i < rows.length) {
        var end = rows[i];
        var start = end;
        while (i + 1 < rows.length && rows[i + 1] === start - 1) { start = rows[i + 1]; i++; }
        sheet.deleteRows(start, end - start + 1);
        deleted += end - start + 1;
        i++;
      }
      return deleted;
    });
  },

  /** Menghapus rentang baris berurutan (dipakai untuk memangkas BOT_LOGS). */
  deleteRowRange: function (name, startRow, count) {
    var self = this;
    if (startRow < 2 || count < 1) return 0;
    return this.withLock(function () {
      self.getSheet(name).deleteRows(startRow, count);
      return count;
    });
  }
};
