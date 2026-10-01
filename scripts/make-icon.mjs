// Generates the Elemental Brawl app icon entirely in code:
//   build/icon.png  (1024x1024)
//   build/icon.icns (macOS icon set, PNG-based entries)
// A tiny scanline rasterizer with 4x supersampling draws a bold six-element emblem.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'build');
const SIZE = 1024;
const SS = 4;
const W = SIZE * SS;
const buf = new Float32Array(W * W * 4); // premultiplied-ish RGBA in 0..1

const hex = (h, a = 1) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255, a];

/** Fill one or more closed contours (even-odd) with a color or shader(x, y). */
function fill(contours, paint) {
  const edges = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pts of contours) {
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if (y0 === y1) continue;
      edges.push([x0 * SS, y0 * SS, x1 * SS, y1 * SS]);
      minY = Math.min(minY, y0 * SS, y1 * SS);
      maxY = Math.max(maxY, y0 * SS, y1 * SS);
    }
  }
  const y0i = Math.max(0, Math.floor(minY));
  const y1i = Math.min(W - 1, Math.ceil(maxY));
  const xs = [];
  for (let y = y0i; y <= y1i; y++) {
    const yc = y + 0.5;
    xs.length = 0;
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= yc && yc < by) || (by <= yc && yc < ay)) xs.push(ax + ((yc - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.round(xs[k]));
      const xb = Math.min(W, Math.round(xs[k + 1]));
      for (let x = xa; x < xb; x++) {
        const c = typeof paint === 'function' ? paint(x / SS, y / SS) : paint;
        const o = (y * W + x) * 4;
        const a = c[3];
        buf[o] = buf[o] * (1 - a) + c[0] * a;
        buf[o + 1] = buf[o + 1] * (1 - a) + c[1] * a;
        buf[o + 2] = buf[o + 2] * (1 - a) + c[2] * a;
        buf[o + 3] = buf[o + 3] * (1 - a) + a;
      }
    }
  }
}

const circle = (cx, cy, r, n = 256) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);

function roundRect(x, y, w, h, r) {
  const pts = [];
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= 24; i++) {
      const a = a0 + (i / 24) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  return pts;
}

function sector(cx, cy, r0, r1, a0, a1, n = 64) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (a1 - a0);
    pts.push([cx + Math.cos(a) * r1, cy + Math.sin(a) * r1]);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + (i / n) * (a1 - a0);
    pts.push([cx + Math.cos(a) * r0, cy + Math.sin(a) * r0]);
  }
  return pts;
}

/** Kite pointing outward at angle a: tip at rTip, shoulders at rShoulder with half-width w. */
function kite(cx, cy, a, rTip, rShoulder, w, rBase) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const px = -s;
  const py = c;
  return [
    [cx + c * rTip, cy + s * rTip],
    [cx + c * rShoulder + px * w, cy + s * rShoulder + py * w],
    [cx + c * rBase, cy + s * rBase],
    [cx + c * rShoulder - px * w, cy + s * rShoulder - py * w],
  ];
}

// ---------------------------------------------------------------------------
const INK = hex(0x140a10);
const C = 512;
const ELEM = [0xff5a1f, 0xffd21a, 0x8fe8b0, 0x1fb5c9, 0x7cc8ff, 0xc08a4a]; // fire, lightning, wind, water, frost, earth

// Background squircle with a sunset gradient
const bgShape = roundRect(100, 100, 824, 824, 185);
fill([roundRect(92, 100, 840, 840, 190)], hex(0x000000, 0.35)); // soft drop shadow
fill([bgShape], (x, y) => {
  const dx = x - C;
  const dy = y - 470;
  const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 560);
  const t = (y - 100) / 824;
  const top = [0.42, 0.13, 0.32];
  const bot = [0.98, 0.45, 0.2];
  const g = [top[0] + (bot[0] - top[0]) * t, top[1] + (bot[1] - top[1]) * t, top[2] + (bot[2] - top[2]) * t];
  const k = 1 - d * 0.55;
  return [g[0] * k + 0.05, g[1] * k + 0.02, g[2] * k + 0.05, 1];
});
// Sun glow behind the emblem
for (let i = 0; i < 6; i++) fill([circle(C, C, 380 - i * 40)], hex(0xffd080, 0.06));

// Outer element ring: six segments with ink borders
const gap = 0.07;
for (let i = 0; i < 6; i++) {
  const a0 = -Math.PI / 2 + (i / 6) * Math.PI * 2 - Math.PI / 6;
  const a1 = a0 + (Math.PI * 2) / 6;
  fill([sector(C, C, 300, 392, a0 + gap * 0.4, a1 - gap * 0.4)], INK);
  fill([sector(C, C, 314, 378, a0 + gap * 0.62, a1 - gap * 0.62)], hex(ELEM[i]));
  fill([sector(C, C, 352, 378, a0 + gap * 0.62, a1 - gap * 0.62)], hex(0xffffff, 0.22));
}

// Six-point star, each point in its element color
for (let i = 0; i < 6; i++) {
  const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
  fill([kite(C, C, a, 300, 150, 96, 30)], INK);
}
for (let i = 0; i < 6; i++) {
  const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
  fill([kite(C, C, a, 272, 150, 76, 48)], hex(ELEM[i]));
  // highlight facet
  const c = Math.cos(a);
  const s = Math.sin(a);
  fill(
    [
      [
        [C + c * 272, C + s * 272],
        [C + c * 150 - s * 76, C + s * 150 + c * 76],
        [C + c * 160, C + s * 160],
      ],
    ],
    hex(0xffffff, 0.35),
  );
}

// Center medallion
fill([circle(C, C, 150)], INK);
fill([circle(C, C, 128)], (x, y) => {
  const t = (y - (C - 128)) / 256;
  return [1, 0.92 - t * 0.25, 0.55 - t * 0.35, 1];
});
fill([circle(C - 30, C - 35, 60)], hex(0xffffff, 0.35));
// Spark glyph in the middle
const spark = [];
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
  const r = i % 2 ? 34 : 96;
  spark.push([C + Math.cos(a) * r, C + Math.sin(a) * r]);
}
const sparkOutline = spark.map(([x, y]) => [C + (x - C) * 1.25, C + (y - C) * 1.25]);
fill([sparkOutline], INK);
fill([spark], hex(0xfffaf0));

// Ink border around the squircle
fill([roundRect(100, 100, 824, 824, 185), roundRect(118, 118, 788, 788, 168)], INK);

// ---------------------------------------------------------------------------
function downsample(size) {
  const out = Buffer.alloc(size * size * 4);
  const f = W / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const y0 = Math.floor(y * f);
      const y1 = Math.floor((y + 1) * f);
      const x0 = Math.floor(x * f);
      const x1 = Math.floor((x + 1) * f);
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const o = (yy * W + xx) * 4;
          // buf holds premultiplied color: average, then un-premultiply.
          r += buf[o];
          g += buf[o + 1];
          b += buf[o + 2];
          a += buf[o + 3];
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * size + x) * 4;
      out[o] = a > 0 ? Math.min(255, Math.round((r / a) * 255)) : 0;
      out[o + 1] = a > 0 ? Math.min(255, Math.round((g / a) * 255)) : 0;
      out[o + 2] = a > 0 ? Math.min(255, Math.round((b / a) * 255)) : 0;
      out[o + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(rgba, size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
const sizes = [16, 32, 64, 128, 256, 512, 1024];
const pngs = {};
for (const s of sizes) pngs[s] = png(downsample(s), s);
writeFileSync(join(OUT, 'icon.png'), pngs[1024]);
writeFileSync(join(OUT, 'icon-512.png'), pngs[512]);

// ICNS container with PNG payloads
const entries = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 256],
  ['ic14', 512],
];
const parts = entries.map(([type, s]) => {
  const head = Buffer.alloc(8);
  head.write(type, 0, 'ascii');
  head.writeUInt32BE(8 + pngs[s].length, 4);
  return Buffer.concat([head, pngs[s]]);
});
const body = Buffer.concat(parts);
const header = Buffer.alloc(8);
header.write('icns', 0, 'ascii');
header.writeUInt32BE(8 + body.length, 4);
writeFileSync(join(OUT, 'icon.icns'), Buffer.concat([header, body]));
console.log(`Icon written: build/icon.png, build/icon.icns (${(8 + body.length) / 1024 | 0} KB)`);
