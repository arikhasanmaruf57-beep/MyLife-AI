/**
 * Deduplikasi pesan webhook.
 * Meta dapat mengirim ulang webhook yang sama (terutama bila balasan lambat). Tanpa deduplikasi,
 * pengguna menerima jawaban ganda dan kuota Gemini terbuang.
 *
 * Lapisan 1: CacheService (cepat, bertahan hingga 6 jam).
 * Lapisan 2: kolom message_id di CHAT_HISTORY (cadangan jika cache kosong/terhapus).
 */
var DedupeService = {
  TTL_SECONDS: 21600,

  _cacheKey: function (key) {
    return 'dd_' + String(key).slice(0, 240);
  },

  /**
   * Mencoba "mengklaim" sebuah ID pesan.
   * @return {boolean} true jika pesan BARU (silakan proses); false jika duplikat.
   */
  claim: function (key) {
    var self = this;
    if (!key) return true;
    var cache = CacheService.getScriptCache();
    var cacheKey = this._cacheKey(key);
    return Db.tryLock(function () {
      if (cache.get(cacheKey)) return false;
      var rawId = String(key).replace(/^[a-z]+:/, '');
      var recent = [];
      try { recent = Db.readTail(SHEETS.CHAT_HISTORY, 200); } catch { recent = []; }
      for (var i = 0; i < recent.length; i++) {
        if (recent[i].message_id && recent[i].message_id === rawId) {
          cache.put(cacheKey, '1', self.TTL_SECONDS);
          return false;
        }
      }
      cache.put(cacheKey, '1', self.TTL_SECONDS);
      return true;
    }, 10000);
  }
};
