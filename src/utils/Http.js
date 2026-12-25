/**
 * Pembungkus UrlFetchApp dengan percobaan ulang (exponential backoff) dan anggaran waktu.
 *
 * KETERBATASAN APPS SCRIPT: UrlFetchApp tidak punya parameter timeout yang bisa diatur.
 * Karena itu kita membatasi TOTAL waktu percobaan ulang lewat `budgetMs`; satu permintaan tunggal
 * tetap dibatasi oleh timeout internal Google.
 */
var Http = {
  /**
   * @param {string} url
   * @param {Object} params parameter UrlFetchApp.fetch
   * @param {{maxRetries:number, budgetMs:number, retryStatuses:number[]}} opts
   * @return {{status:number, text:string, headers:Object, networkError:?string}}
   */
  request: function (url, params, opts) {
    var o = opts || {};
    var maxRetries = o.maxRetries === undefined ? 2 : o.maxRetries;
    var budgetMs = o.budgetMs || 30000;
    var retryStatuses = o.retryStatuses || [429, 500, 502, 503, 504];
    var started = Date.now();
    var attempt = 0;
    var last = null;
    var fetchParams = Object.assign({}, params || {}, { muteHttpExceptions: true });

    while (true) {
      var delay = Math.min(8000, 1000 * Math.pow(2, attempt));
      try {
        var res = UrlFetchApp.fetch(url, fetchParams);
        var headers = (res.getHeaders && res.getHeaders()) || {};
        last = { status: res.getResponseCode(), text: res.getContentText(), headers: headers, networkError: null };
        if (retryStatuses.indexOf(last.status) === -1) return last;
        var retryAfter = Number(headers['Retry-After'] || headers['retry-after']);
        if (retryAfter > 0) delay = Math.min(retryAfter * 1000, 10000);
      } catch (e) {
        last = { status: 0, text: '', headers: {}, networkError: String((e && e.message) || e) };
      }
      attempt++;
      if (attempt > maxRetries || (Date.now() - started) + delay > budgetMs) return last;
      Utilities.sleep(delay);
    }
  }
};
