/* Reads .env from the project folder (no extra package needed). */
'use strict';
const fs = require('fs'), path = require('path');
function loadEnv(dir) {
  const f = path.join(dir, '.env');
  if (!fs.existsSync(f)) return false;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (!m) continue;
    let v = m[2]; if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
  return true;
}
module.exports = { loadEnv };
