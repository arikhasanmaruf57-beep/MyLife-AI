/**
 * Error aplikasi dengan kode yang stabil. Kode dipakai untuk memilih pesan ramah bagi pengguna
 * (lihat ChatService._errorReply) tanpa membocorkan detail teknis.
 *
 * Kode yang dipakai:
 * CONFIG_MISSING, CONFIG_UNKNOWN_KEY, DB_NOT_INITIALIZED, DB_OPEN_FAILED, DB_SCHEMA_MISMATCH,
 * DB_UNKNOWN_SHEET, LOCK_TIMEOUT, VALIDATION, GEMINI_AUTH, GEMINI_RATE_LIMIT, GEMINI_MODEL_NOT_FOUND,
 * GEMINI_UNAVAILABLE, GEMINI_BLOCKED, GEMINI_EMPTY, GEMINI_BAD_REQUEST, WHATSAPP_ERROR, UNAUTHORIZED
 */
var AppError = class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details === undefined ? null : details;
  }
};
