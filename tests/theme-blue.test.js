'use strict';
/* Owner, 16 Dec 2026: New Budget moves from green to blue (deep blue, peacock, slate blue) everywhere except the Wealth
   page, which keeps its green; a new blue app icon. This audit fails if a green colour comes back outside Wealth.
   A colour counts as green when its hue is 75–175° with real saturation (very light or very dark greys don't count). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const X = require('./lib/extract');

const ROOT = path.join(__dirname, '..');
function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return {h: 0, s: 0, l};
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return {h: h * 60, s, l};
}
const isGreen = (r, g, b) => { const c = hsl(r, g, b); return c.h >= 75 && c.h <= 175 && c.s > 0.15 && c.l > 0.04 && c.l < 0.97; };
function greens(text) {
  const out = [];
  text.split('\n').forEach((ln, i) => {
    for (const m of ln.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      let r, g, b;
      if (m[1]) { const x = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; [r, g, b] = [0, 2, 4].map(k => parseInt(x.slice(k, k + 2), 16)); }
      else [r, g, b] = [+m[2], +m[3], +m[4]];
      if (isGreen(r, g, b)) out.push({line: i + 1, col: m[0], text: ln.trim()});
    }
  });
  return out;
}
// Where green may stay: the Wealth page only (its restored tokens, its own record button and timeline, its kind colours),
// and real banks' own brand colours on cards.
const WEALTH_OK = [/#v-wealth\{/, /^\s*border:1px solid color-mix\(in srgb,#10b981/, /^\.wx-record /, /^\.wx-dot\{/, /^\.wx-snap:first-child \.wx-dot/,
  /^Retirement: \['Retirement'/, /class="wx-record" data-act="balances"/, /\[\/stan\|standard chartered\/i/];

test('no green anywhere in New Budget outside the Wealth page', () => {
  const left = greens(X.read('index.html')).filter(g => !WEALTH_OK.some(re => re.test(g.text))).map(g => ({line: g.line, col: g.col, text: g.text.slice(0, 90)}));
  assert.deepEqual(left, [], 'green found outside Wealth');
  for (const f of ['contacts/index.html', 'reader/js/formats.js', 'manifest.webmanifest'])
    assert.deepEqual(greens(X.read(f)), [], f);
});

test('the main colours are the blue family, day and night', () => {
  const src = X.read('index.html');
  const root = src.slice(src.indexOf(':root{'), src.indexOf('@supports (transition-timing-function'));
  for (const v of ['--accent:#1d4f8c', '--btn-a:#2a63a6', '--btn-b:#173f73', '--good:#0a86a8', '--hero-c:#1d4f8c', '--card-a:#061629']) assert.ok(root.includes(v), v);
  const dark = src.slice(src.indexOf(':root[data-theme="dark"]{'));
  for (const v of ['--accent:#72a3dc', '--good:#2bb4d6', '--hero-c:#1d4a80']) assert.ok(dark.includes(v), v);
  // The theme still fits: in day and night, text in the accent is readable (WCAG AA, 4.5:1).
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(cr('#1d4f8c', '#ffffff') >= 4.5 && cr('#72a3dc', '#111318') >= 4.5 && cr('#075e78', '#e1f2f7') >= 4.5 && cr('#72d4ee', '#111318') >= 4.5);
});

test('Wealth keeps its green, day and night, and only on New Budget (the live app is left alone)', () => {
  const src = X.read('index.html');
  assert.match(src, /html:not\(\.v1\) #v-wealth\{--accent:#1f7a4d;[^}]*--wx-a:#f0fdf7;[^}]*--hero-c:#1f7a4d;/);
  assert.match(src, /html:not\(\.v1\):not\(\[data-theme="light"\]\) #v-wealth\{--accent:#55b085;[^}]*--wx-ink:#fff;/);
  assert.match(src, /html:not\(\.v1\)\[data-theme="dark"\] #v-wealth\{--accent:#55b085;/);
  const keys = [...src.matchAll(/#v-wealth\{([^}]*)\}/g)].map(m => [...m[1].matchAll(/(--[\w-]+):/g)].map(x => x[1]).sort().join());
  assert.equal(keys.length, 3); assert.equal(keys[1], keys[0], 'night restores every token that day restores'); assert.equal(keys[2], keys[0]);
  assert.match(src, /html\.v1\{--accent:#2563eb;/, 'the live app keeps its own blue');
});

// A tiny PNG reader (8-bit RGB or RGBA, not interlaced), to check the icons without packages.
function png(file) {
  const b = fs.readFileSync(path.join(ROOT, file)), w = b.readUInt32BE(16), h = b.readUInt32BE(20), ct = b[25], bpp = ct === 6 ? 4 : 3;
  assert.equal(b[24], 8, file + ' 8-bit'); assert.ok(ct === 2 || ct === 6, file + ' RGB/RGBA'); assert.equal(b[28], 0, file + ' not interlaced');
  const idat = []; for (let p = 8; p < b.length;) { const n = b.readUInt32BE(p), t = b.toString('ascii', p + 4, p + 8); if (t === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h * bpp), st = w * bpp;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)];
    for (let x = 0; x < st; x++) {
      const v = raw[y * (st + 1) + 1 + x], a = x >= bpp ? px[y * st + x - bpp] : 0, u = y ? px[(y - 1) * st + x] : 0, c = x >= bpp && y ? px[(y - 1) * st + x - bpp] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      px[y * st + x] = (v + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]) & 255;
    }
  }
  return {w, h, bpp, at: (x, y) => [...px.subarray((y * w + x) * bpp, (y * w + x) * bpp + bpp)]};
}
test('the app icons are the new blue design at every size, with no green pixel', () => {
  for (const [f, size] of [['icons/icon-192.png', 192], ['icons/icon-512.png', 512], ['icons/maskable-512.png', 512], ['icons/apple-touch-icon.png', 180]]) {
    const P = png(f); assert.equal(P.w, size, f); assert.equal(P.h, size, f);
    let green = 0, blue = 0, n = 0;
    for (let y = 0; y < P.h; y += 3) for (let x = 0; x < P.w; x += 3) {
      const [r, g, b, a = 255] = P.at(x, y); if (a < 128) continue; n++;
      if (isGreen(r, g, b)) green++;
      const c = hsl(r, g, b); if (c.s > 0.3 && c.h >= 190 && c.h <= 230) blue++;
    }
    assert.equal(green, 0, f + ' has green pixels');
    assert.ok(blue / n > 0.6, f + ' is mostly blue');
  }
  const man = JSON.parse(X.read('manifest.webmanifest'));
  assert.deepEqual(man.icons.map(i => i.src), ['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']);
  const logo = X.read('index.html').match(/<g class="lm-new">(.*?)<\/g>/)[1];
  assert.match(logo, /fill="url\(#lgMark\)"/); assert.equal((logo.match(/<path /g) || []).length, 3, 'the same three-part ring as the icon');
});
