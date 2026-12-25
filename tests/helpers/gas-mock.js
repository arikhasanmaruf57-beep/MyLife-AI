'use strict';
/**
 * Lingkungan uji: menjalankan SELURUH source src/ di dalam vm context yang meniru runtime Google Apps Script
 * (PropertiesService, SpreadsheetApp, UrlFetchApp, CacheService, LockService, Utilities, ContentService).
 * Tidak ada panggilan jaringan nyata; semua layanan Google/Meta/Gemini dipalsukan (mock).
 */
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SRC_DIR = path.join(__dirname, '..', '..', 'src');

function listJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

// ------------------------------------------------------------------ Spreadsheet mock
class MockRange {
  constructor(sheet, row, col, numRows, numCols) {
    if (row < 1 || col < 1 || numRows < 1 || numCols < 1) throw new Error('Range tidak valid');
    if (row + numRows - 1 > sheet.maxRows) throw new Error('Range di luar batas sheet: baris ' + (row + numRows - 1) + ' > ' + sheet.maxRows);
    Object.assign(this, { sheet, row, col, numRows, numCols });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const line = [];
      for (let c = 0; c < this.numCols; c++) {
        const v = (this.sheet.data[this.row - 1 + r] || [])[this.col - 1 + c];
        line.push(v === undefined || v === null ? '' : v);
      }
      out.push(line);
    }
    return out;
  }
  setValues(values) {
    if (values.length !== this.numRows || values[0].length !== this.numCols) throw new Error('Dimensi setValues tidak cocok');
    for (let r = 0; r < this.numRows; r++) {
      const rowIdx = this.row - 1 + r;
      while (this.sheet.data.length <= rowIdx) this.sheet.data.push([]);
      for (let c = 0; c < this.numCols; c++) {
        const colIdx = this.col - 1 + c;
        let v = values[r][c];
        const isText = this.sheet.formats[rowIdx + ':' + colIdx] === '@';
        if (!isText && typeof v === 'string') {
          if (/^[=+\-@]/.test(v)) v = '#FORMULA:' + v; // Sheets akan mengevaluasi sebagai rumus
          else if (/^\d+$/.test(v)) v = Number(v); // Sheets mengubah teks angka menjadi angka
        }
        this.sheet.data[rowIdx][colIdx] = v;
      }
    }
    return this;
  }
  setNumberFormat(fmt) {
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) this.sheet.formats[(this.row - 1 + r) + ':' + (this.col - 1 + c)] = fmt;
    }
    return this;
  }
}

class MockSheet {
  constructor(name) {
    this.name = name;
    this.data = [];
    this.formats = {};
    this.maxRows = 1000;
    this.frozen = 0;
  }
  getName() { return this.name; }
  getLastRow() {
    for (let i = this.data.length - 1; i >= 0; i--) {
      if (this.data[i].some((v) => v !== '' && v !== undefined && v !== null)) return i + 1;
    }
    return 0;
  }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(pos, n) { this.maxRows += n; }
  getRange(r, c, nr = 1, nc = 1) { return new MockRange(this, r, c, nr, nc); }
  deleteRows(start, count) {
    if (start < 1 || start + count - 1 > this.maxRows) throw new Error('deleteRows di luar batas');
    this.data.splice(start - 1, count);
  }
  setFrozenRows(n) { this.frozen = n; }
}

class MockSpreadsheet {
  constructor(id, name) { this.id = id; this.name = name; this.sheets = [new MockSheet('Sheet1')]; }
  getId() { return this.id; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new MockSheet(n); this.sheets.push(s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}

// ------------------------------------------------------------------ environment
function response(status, body, headers) {
  return {
    getResponseCode: () => status,
    getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)),
    getHeaders: () => headers || {}
  };
}

function createEnv(options = {}) {
  const props = new Map(Object.entries(options.properties || {}));
  const spreadsheets = new Map();
  const cacheStore = new Map();
  const state = { lockFails: false, sleeps: [], uuidCounter: 0, now: options.now || null };
  const fetchCalls = [];
  const fetchRules = [];

  const sandbox = {
    console: options.verbose ? console : { log() {}, warn() {}, error() {}, info() {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => Object.fromEntries(props),
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); },
        deleteProperty: (k) => { props.delete(k); }
      })
    },
    SpreadsheetApp: {
      create: (name) => {
        const id = 'sheet_' + crypto.randomBytes(6).toString('hex');
        const ss = new MockSpreadsheet(id, name);
        spreadsheets.set(id, ss);
        return ss;
      },
      openById: (id) => {
        if (!spreadsheets.has(id)) throw new Error('Spreadsheet tidak ditemukan: ' + id);
        return spreadsheets.get(id);
      }
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => { cacheStore.set(k, String(v)); },
        remove: (k) => { cacheStore.delete(k); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => !state.lockFails,
        releaseLock: () => {}
      })
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: (ms) => { state.sleeps.push(ms); },
      formatDate: (date, tz, pattern) => {
        if (pattern === 'EEEE, d MMMM yyyy HH:mm') {
          const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
          const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
          return `${p.weekday}, ${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
        }
        throw new Error('Pola formatDate tidak didukung mock: ' + pattern);
      }
    },
    ContentService: {
      MimeType: { TEXT: 'TEXT', JSON: 'JSON' },
      createTextOutput: (text) => ({
        text, mime: null,
        setMimeType(m) { this.mime = m; return this; },
        getContent() { return this.text; }
      })
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        const call = { url, params: JSON.parse(JSON.stringify(params || {})) };
        fetchCalls.push(call);
        for (const rule of fetchRules) {
          if (rule.match(url, call.params)) {
            const item = rule.responses.length > 1 ? rule.responses.shift() : rule.responses[0];
            if (typeof item === 'function') return item(url, call.params);
            if (item instanceof Error) throw item;
            return item;
          }
        }
        throw new Error('UrlFetchApp: tidak ada mock untuk ' + url);
      }
    }
  };

  const context = vm.createContext(sandbox);
  const files = listJsFiles(SRC_DIR);
  const ordered = options.reverseLoad ? files.slice().reverse() : files;
  for (const file of ordered) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: path.relative(SRC_DIR, file) });
  }

  const env = {
    context,
    props,
    state,
    spreadsheets,
    cacheStore,
    fetchCalls,
    files,
    response,
    run: (code) => vm.runInContext(code, context),
    /** Hasil sebagai objek JSON biasa (menghindari beda realm saat deepStrictEqual). */
    json: (code) => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', context)),
    setProps(obj) {
      Object.entries(obj).forEach(([k, v]) => props.set(k, String(v)));
      vm.runInContext('Config.reset()', context);
    },
    /** Daftarkan mock URL. responses: objek response, fungsi, Error, atau array (antrian; yang terakhir diulang). */
    onFetch(match, responses) {
      const matcher = typeof match === 'function' ? match : (url) => (match instanceof RegExp ? match.test(url) : url.includes(match));
      fetchRules.push({ match: matcher, responses: Array.isArray(responses) ? responses.slice() : [responses] });
    },
    fetchCallsTo(match) {
      return fetchCalls.filter((c) => (match instanceof RegExp ? match.test(c.url) : c.url.includes(match)));
    },
    /** Isi semua properti wajib dengan nilai uji (bukan secret asli) lalu buat database. */
    setupReady(extra = {}) {
      env.setProps(Object.assign({
        GEMINI_API_KEY: 'TEST_GEMINI_KEY_123456',
        WHATSAPP_ACCESS_TOKEN: 'TEST_WA_TOKEN_123456',
        WHATSAPP_VERIFY_TOKEN: 'test-verify-token-0123456789',
        WHATSAPP_PHONE_NUMBER_ID: '111222333',
        ALLOWED_NUMBERS: '6281111111111,6282222222222',
        ADMIN_NUMBERS: '6283333333333',
        PROXY_SHARED_SECRET: 'proxy-secret-for-tests-0123456789'
      }, extra));
      env.run('Db.initialize()');
      env.run('Log.reset()');
      return env;
    },
    sheetRows(name) {
      const ss = spreadsheets.get(props.get('SPREADSHEET_ID'));
      const sheet = ss.getSheetByName(name);
      const headers = env.json('SCHEMA')[name];
      const rows = [];
      for (let r = 2; r <= sheet.getLastRow(); r++) {
        const obj = {};
        headers.forEach((h, i) => { obj[h] = String((sheet.data[r - 1] || [])[i] ?? ''); });
        rows.push(obj);
      }
      return rows;
    }
  };
  return env;
}

/** Respons Gemini sukses minimal. */
function geminiOk(text, extra = {}) {
  return response(200, Object.assign({
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 }
  }, extra));
}

/** Payload webhook WhatsApp berisi satu pesan teks. */
function waPayload({ from = '6281111111111', id = 'wamid.TEST1', text = 'Halo', timestamp, name = 'Budi', phoneNumberId = '111222333', type = 'text' } = {}) {
  const ts = String(timestamp || Math.floor(Date.now() / 1000));
  const message = { from, id, timestamp: ts, type };
  if (type === 'text') message.text = { body: text };
  return {
    object: 'whatsapp_business_account',
    entry: [{
      id: 'WABA_ID',
      changes: [{
        field: 'messages',
        value: {
          messaging_product: 'whatsapp',
          metadata: { display_phone_number: '15551234567', phone_number_id: phoneNumberId },
          contacts: [{ profile: { name }, wa_id: from }],
          messages: [message]
        }
      }]
    }]
  };
}

module.exports = { createEnv, geminiOk, waPayload, response, SRC_DIR, listJsFiles };
