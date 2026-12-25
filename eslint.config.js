'use strict';
const globals = require('globals');

// Semua modul proyek adalah variabel global Apps Script (tanpa import/export).
const projectGlobals = Object.fromEntries([
  'APP', 'SHEETS', 'SCHEMA', 'CONFIG_SPEC', 'MSG', 'AppError', 'Utils', 'Http', 'Config', 'Personas', 'Log', 'Db',
  'UserService', 'MemoryService', 'DedupeService', 'GeminiService', 'WhatsAppAdapter', 'WebhookHandler',
  'ChatService', 'CommandService', 'ApiRouter'
].map((n) => [n, 'readonly']));

const gasGlobals = Object.fromEntries([
  'PropertiesService', 'SpreadsheetApp', 'UrlFetchApp', 'CacheService', 'LockService', 'Utilities', 'ContentService'
].map((n) => [n, 'readonly']));

module.exports = [
  { ignores: ['dist/**', 'node_modules/**', '.wrangler/**'] },
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...gasGlobals, ...projectGlobals, console: 'readonly' }
    },
    rules: {
      'no-undef': 'error',
      'no-redeclare': 'off', // setiap modul memang dideklarasikan sebagai var global
      'no-unused-vars': ['warn', { vars: 'local', args: 'none' }],
      'no-var': 'off',
      eqeqeq: ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error'
    }
  },
  {
    files: ['scripts/**/*.js', 'tests/**/*.js', 'config/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node } },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none' }] }
  },
  {
    files: ['cloudflare-worker/**/*.mjs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.serviceworker, ...globals.node } },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none' }] }
  }
];
