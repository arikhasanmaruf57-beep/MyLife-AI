/**
 * Logging Service.
 * - Menulis ke console (Executions log Apps Script) dan ke sheet BOT_LOGS (dikumpulkan lalu ditulis sekali
 *   lewat Log.flush() di akhir setiap permintaan, supaya hemat panggilan Sheets).
 * - Nomor telepon selalu disamarkan; nilai secret otomatis disensor. Logging tidak pernah melempar error.
 */
var Log = {
  LEVELS: { DEBUG: 10, INFO: 20, WARN: 30, ERROR: 40 },
  _buffer: [],

  reset: function () {
    this._buffer = [];
  },

  _enabled: function (level) {
    return this.LEVELS[level] >= (this.LEVELS[Config.get('LOG_LEVEL')] || this.LEVELS.INFO);
  },

  _write: function (level, component, event, message, details, phone) {
    try {
      if (!this._enabled(level)) return;
      var secrets = Config.secretValues();
      var detailText = '';
      if (details !== undefined && details !== null && details !== '') {
        detailText = typeof details === 'string' ? details : JSON.stringify(details);
      }
      var row = {
        timestamp: Utils.nowIso(),
        level: level,
        component: component,
        phone: Utils.maskPhone(phone),
        event: event,
        message: Utils.truncate(Utils.redact(message, secrets), 500),
        details: Utils.truncate(Utils.redact(detailText, secrets), 1500)
      };
      console.log('[' + level + '] ' + component + '/' + event + ': ' + row.message);
      this._buffer.push(row);
      if (this._buffer.length >= 50) this.flush();
    } catch (e) {
      console.error('[Log] gagal mencatat: ' + ((e && e.message) || e));
    }
  },

  debug: function (component, event, message, details, phone) { this._write('DEBUG', component, event, message, details, phone); },
  info: function (component, event, message, details, phone) { this._write('INFO', component, event, message, details, phone); },
  warn: function (component, event, message, details, phone) { this._write('WARN', component, event, message, details, phone); },
  error: function (component, event, message, details, phone) { this._write('ERROR', component, event, message, details, phone); },

  /** Menulis log yang tertahan ke BOT_LOGS. Dipanggil di akhir doGet/doPost. */
  flush: function () {
    if (!this._buffer.length) return;
    var rows = this._buffer;
    this._buffer = [];
    try {
      Db.appendObjects(SHEETS.BOT_LOGS, rows);
      this._prune();
    } catch (e) {
      console.error('[Log.flush] gagal menulis BOT_LOGS: ' + ((e && e.message) || e));
    }
  },

  /** Menghapus log terlama jika jumlah baris melebihi LOG_MAX_ROWS (+20%). */
  _prune: function () {
    var max = Config.get('LOG_MAX_ROWS');
    var dataRows = Db.getSheet(SHEETS.BOT_LOGS).getLastRow() - 1;
    if (dataRows > Math.floor(max * 1.2)) {
      Db.deleteRowRange(SHEETS.BOT_LOGS, 2, dataRows - max);
    }
  }
};
