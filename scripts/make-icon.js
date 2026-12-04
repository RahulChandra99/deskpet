// Draws the app icon: the default cat's face on a soft rounded square.
// Run with Electron (it has nativeImage for PNG encoding):  npx electron scripts/make-icon.js
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const S = require('../src/sprites');

app.whenReady().then(() => {
  const size = 1024;
  const buf = Buffer.alloc(size * size * 4); // BGRA, starts transparent
  const set = (x, y, [r, g, b]) => {
    const i = (y * size + x) * 4;
    buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = 255;
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // Rounded square with a top-to-bottom gradient, inset like macOS icons.
  const inset = 100;
  const radius = 185;
  const top = hex('#dcebfb');
  const bottom = hex('#f6e7d2');
  for (let y = inset; y < size - inset; y++) {
    for (let x = inset; x < size - inset; x++) {
      const dx = Math.max(inset + radius - x, 0, x - (size - inset - radius - 1));
      const dy = Math.max(inset + radius - y, 0, y - (size - inset - radius - 1));
      if (dx * dx + dy * dy > radius * radius) continue;
      const t = (y - inset) / (size - 2 * inset);
      set(x, y, top.map((c, k) => Math.round(c + (bottom[k] - c) * t)));
    }
  }

  // The cat's head from its loaf frame, scaled up as chunky pixels.
  const rows = S.face({ species: 'cat' });
  const pal = S.palette('cream');
  const headRows = rows.length;
  const px = 48;
  const ox = Math.round((size - S.HEAD_W * px) / 2);
  const oy = Math.round((size - headRows * px) / 2) + 20;
  for (let r = 0; r < headRows; r++) {
    for (let c = 0; c < S.HEAD_W; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      const color = hex(pal[ch]);
      for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) set(ox + c * px + x, oy + r * px + y, color);
    }
  }

  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.writeFileSync(out, nativeImage.createFromBitmap(buf, { width: size, height: size }).toPNG());
  console.log('wrote', out);
  app.quit();
});
