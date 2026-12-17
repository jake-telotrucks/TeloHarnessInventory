/* Syntax-checks every script in the server, the app and the desktop app. */
'use strict';
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'); let bad = 0;
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
/* the desktop app's own scripts too (not its node_modules or its builds) */
const desktop = ['main.js', 'preload.js', path.join('build', 'make-icon.js')].map(f => path.join(root, 'desktop', f)).filter(f => fs.existsSync(f));
for (const f of [...walk(path.join(root, 'server')), ...walk(path.join(root, 'scripts')), ...walk(path.join(root, 'web', 'js')), ...desktop]) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad++; console.error(String(e.stderr)); }
}
console.log(bad ? `${bad} file(s) failed` : 'All scripts OK'); process.exit(bad ? 1 : 0);
