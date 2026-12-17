/* The TELO Harness Inventory app icon: the white TELO "T" mark on TELO green with a small leaf-green wiring harness under it
   (chosen by Jake, 17 Dec 2026). The design is build/icon.svg. Its pictures are kept in the repository, made from that SVG
   in a browser so they match it exactly:
     build/icon.png                       1024 x 1024, for the installers (Windows .ico and Mac .icns are made from it)
     ../web/assets/app-icon.png           256 x 256, the site's icon
     ../web/download/app-icon.png         256 x 256, the download page's icon
   To change the icon: edit icon.svg, then render it again at those sizes (transparent outside the rounded square).
   This script, run before every installer build, checks the pictures are there and the right size. No packages needed. */
'use strict';
const fs = require('fs'), path = require('path');
const want = [['icon.png', 1024], [path.join('..', '..', 'web', 'assets', 'app-icon.png'), 256], [path.join('..', '..', 'web', 'download', 'app-icon.png'), 256]];
let bad = 0;
for (const [rel, size] of want) {
  const f = path.join(__dirname, rel);
  if (!fs.existsSync(f)) { console.error('Missing', f); bad++; continue; }
  const b = fs.readFileSync(f), png = b.slice(1, 4).toString() === 'PNG', w = png ? b.readUInt32BE(16) : 0, h = png ? b.readUInt32BE(20) : 0;
  if (w !== size || h !== size) { console.error(`${f} is ${w} x ${h}, not ${size} x ${size}`); bad++; }
}
if (bad) process.exit(1);
console.log('App icon OK: build/icon.png, web/assets/app-icon.png and web/download/app-icon.png');
