/* Draws the TELO Harness Inventory app icon: the white TELO "T" mark on TELO green (like TELO Parts), with a short leaf-green barcode
   under it, so the apps are easy to tell apart in the dock and taskbar. No packages needed.
   Writes build/icon.png (1024 x 1024, for the installers), and at 256 x 256 ../web/assets/app-icon.png (the site) and
   ../web/download/app-icon.png (the download page). */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const GREEN = [0x17, 0x3B, 0x2E], WHITE = [255, 255, 255], LEAF = [0x6F, 0xAE, 0x8A];
const T = [[155, 0, 153, 89], [155, 89, 64, 151], [0, 43, 132, 89], [89, 132, 43, 131], [89, 263, 86, 45]]; // the mark, in a 308 x 308 box
const BARS = [3, 1, 2, 1, 1, 3, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 3];   // bar, gap, bar, gap… in units

function draw(N) {
  const pad = 0.06 * N, R = 0.2 * N, S = 0.46 * N / 308, OX = (N - 308 * S) / 2, OY = 0.17 * N;
  /* the barcode: as wide as the mark, under it */
  const unit = 0.46 * N / BARS.reduce((a, b) => a + b, 0), y0 = 0.70 * N, y1 = 0.82 * N, bars = []; let bx = 0.27 * N;
  BARS.forEach((w, i) => { if (i % 2 === 0) bars.push([bx, bx + w * unit]); bx += w * unit; });
  const inRounded = (x, y) => { const a = pad, b = N - pad; if (x < a || x > b || y < a || y > b) return false;
    const cx = x < a + R ? a + R : x > b - R ? b - R : x, cy = y < a + R ? a + R : y > b - R ? b - R : y; return (x - cx) ** 2 + (y - cy) ** 2 <= R * R; };
  const inT = (x, y) => T.some(([rx, ry, w, h]) => { const u = (x - OX) / S, v = (y - OY) / S; return u >= rx && u < rx + w && v >= ry && v < ry + h; });
  const inBar = (x, y) => y >= y0 && y < y1 && bars.some(([a, b]) => x >= a && x < b);
  const SS = 4, raw = Buffer.alloc((N * 4 + 1) * N);
  for (let y = 0; y < N; y++) {
    raw[y * (N * 4 + 1)] = 0;
    for (let x = 0; x < N; x++) {
      let bg = 0, t = 0, l = 0;
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
        const px = x + (i + 0.5) / SS, py = y + (j + 0.5) / SS;
        if (inRounded(px, py)) { bg++; if (inT(px, py)) t++; else if (inBar(px, py)) l++; }
      }
      const o = y * (N * 4 + 1) + 1 + x * 4, ft = bg ? t / bg : 0, fl = bg ? l / bg : 0;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(GREEN[c] * (1 - ft - fl) + WHITE[c] * ft + LEAF[c] * fl);
      raw[o + 3] = Math.round(bg / (SS * SS) * 255);
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xFFFFFFFF; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(__dirname, 'icon.png'), draw(1024));
const small = draw(256);
for (const d of ['assets', 'download']) { fs.mkdirSync(path.join(__dirname, '..', '..', 'web', d), { recursive: true }); fs.writeFileSync(path.join(__dirname, '..', '..', 'web', d, 'app-icon.png'), small); }
console.log('Wrote build/icon.png, web/assets/app-icon.png and web/download/app-icon.png');
