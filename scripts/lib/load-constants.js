'use strict';
// Memuat src/config/Constants.js di sandbox agar script Node memakai definisi yang SAMA dengan aplikasi.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadConstants() {
  const file = path.join(__dirname, '..', '..', 'src', 'config', 'Constants.js');
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  const get = (name) => JSON.parse(vm.runInContext('JSON.stringify(' + name + ')', context));
  return { APP: get('APP'), SHEETS: get('SHEETS'), SCHEMA: get('SCHEMA'), CONFIG_SPEC: get('CONFIG_SPEC') };
}

module.exports = { loadConstants };
