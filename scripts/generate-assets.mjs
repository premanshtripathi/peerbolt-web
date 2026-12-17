// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');

/** @type {Uint32Array} */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

/** @param {Uint8Array} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = (CRC_TABLE[(c ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {string} type
 * @param {Uint8Array} data
 */
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba
 */
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * @param {number} px
 * @param {number} py
 * @param {readonly [number, number][]} poly
 */
function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] ?? [0, 0];
    const [xj, yj] = poly[j] ?? [0, 0];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Renders the PeerBolt rounded gradient tile + lightning bolt onto an RGBA buffer.
 * @param {Uint8Array} buf
 * @param {number} canvasW
 * @param {number} ox
 * @param {number} oy
 * @param {number} size
 */
function drawLogoMark(buf, canvasW, ox, oy, size) {
  const radius = size * 0.22;
  /** @type {readonly [number, number][]} */
  const bolt = [
    [0.54, 0.16],
    [0.24, 0.56],
    [0.48, 0.56],
    [0.42, 0.84],
    [0.76, 0.44],
    [0.52, 0.44],
  ];

  const x0 = Math.floor(ox);
  const y0 = Math.floor(oy);
  const x1 = Math.ceil(ox + size);
  const y1 = Math.ceil(oy + size);

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const lx = x - ox;
      const ly = y - oy;
      // Rounded-rect signed distance check
      const dx = Math.max(radius - lx, lx - (size - radius), 0);
      const dy = Math.max(radius - ly, ly - (size - radius), 0);
      const dist = Math.hypot(dx, dy) - radius;
      if (dist > 0.75) continue;

      const alpha = dist <= -0.75 ? 1 : Math.max(0, Math.min(1, 0.5 - dist / 1.5));
      const t = Math.max(0, Math.min(1, (lx + ly) / (2 * size)));
      // Deep cobalt (#0d47a1) -> electric blue (#0b63c5) -> cyan (#0891b2)
      let r = Math.round(13 + (8 - 13) * t);
      let g = Math.round(71 + (145 - 71) * t);
      let b = Math.round(161 + (178 - 161) * t);

      if (pointInPolygon(lx / size, ly / size, bolt)) {
        r = 255;
        g = 255;
        b = 255;
      }

      const idx = (y * canvasW + x) * 4;
      const dstR = buf[idx] ?? 0;
      const dstG = buf[idx + 1] ?? 0;
      const dstB = buf[idx + 2] ?? 0;
      const dstA = (buf[idx + 3] ?? 0) / 255;
      const outA = alpha + dstA * (1 - alpha);
      if (outA > 0) {
        buf[idx] = Math.round((r * alpha + dstR * dstA * (1 - alpha)) / outA);
        buf[idx + 1] = Math.round((g * alpha + dstG * dstA * (1 - alpha)) / outA);
        buf[idx + 2] = Math.round((b * alpha + dstB * dstA * (1 - alpha)) / outA);
        buf[idx + 3] = Math.round(outA * 255);
      }
    }
  }
}

/** Compact 5x7 crisp bitmap font for the static OpenGraph social banner. */
/** @type {Readonly<Record<string, readonly string[]>>} */
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10001', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

/**
 * @param {Uint8Array} buf
 * @param {number} w
 * @param {number} h
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {readonly [number, number, number]} rgb
 */
function drawText(buf, w, h, text, x, y, scale, rgb) {
  let cursor = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    for (let row = 0; row < 7; row += 1) {
      const bits = glyph[row] ?? '00000';
      for (let col = 0; col < 5; col += 1) {
        if (bits[col] !== '1') continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            const px = cursor + col * scale + sx;
            const py = y + row * scale + sy;
            if (px < 0 || py < 0 || px >= w || py >= h) continue;
            const idx = (py * w + px) * 4;
            buf[idx] = rgb[0];
            buf[idx + 1] = rgb[1];
            buf[idx + 2] = rgb[2];
            buf[idx + 3] = 255;
          }
        }
      }
    }
    cursor += 6 * scale;
  }
}

/**
 * @param {Uint8Array} buf
 * @param {number} w
 * @param {number} x
 * @param {number} y
 * @param {number} rw
 * @param {number} rh
 * @param {readonly [number, number, number]} fill
 * @param {readonly [number, number, number]} border
 */
function drawBox(buf, w, x, y, rw, rh, fill, border) {
  for (let py = y; py < y + rh; py += 1) {
    for (let px = x; px < x + rw; px += 1) {
      const isEdge = px === x || py === y || px === x + rw - 1 || py === y + rh - 1;
      const c = isEdge ? border : fill;
      const idx = (py * w + px) * 4;
      buf[idx] = c[0];
      buf[idx + 1] = c[1];
      buf[idx + 2] = c[2];
      buf[idx + 3] = 255;
    }
  }
}

// 1. Generate square icons (32, 180, 192, 512)
for (const [filename, size] of [
  ['favicon-32x32.png', 32],
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  const rgba = new Uint8Array(size * size * 4);
  drawLogoMark(rgba, size, 0, 0, size);
  fs.writeFileSync(path.join(publicDir, filename), encodePng(size, size, rgba));
}

// 2. Generate 1200x630 OpenGraph / Twitter preview banner (og-image.png)
const W = 1200;
const H = 630;
const og = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    // Deep obsidian base with subtle radial cyan/cobalt spotlight
    const dx = (x - 940) / 560;
    const dy = (y - 160) / 420;
    const glow = Math.max(0, 1 - Math.hypot(dx, dy));
    const dot = x % 28 === 0 && y % 28 === 0 ? 18 : 0;
    const idx = (y * W + x) * 4;
    og[idx] = Math.min(255, Math.round(7 + glow * 10 + dot));
    og[idx + 1] = Math.min(255, Math.round(10 + glow * 34 + dot));
    og[idx + 2] = Math.min(255, Math.round(16 + glow * 58 + dot));
    og[idx + 3] = 255;
  }
}

// Outer precision border & subtle top accent bar
drawBox(og, W, 36, 36, W - 72, H - 72, [13, 18, 28], [30, 41, 59]);
drawBox(og, W, 36, 36, W - 72, 6, [56, 189, 248], [56, 189, 248]);

// Logo tile
drawLogoMark(og, W, 92, 108, 112);

// Main wordmark & technical subtitle
drawText(og, W, H, 'PEERBOLT', 236, 126, 11, [248, 250, 252]);
drawText(og, W, H, 'OFFLINE-FIRST E2EE LAN FILE SHARING', 92, 266, 4, [56, 189, 248]);
drawText(og, W, H, 'PURE RUST ENGINE | FLUTTER UI | ZERO CLOUD RELAYS', 92, 326, 3, [203, 213, 225]);

// Spec badges along the bottom
const badges = [
  ['NOISE_XX + BLAKE3', 92, 290],
  ['4-OS KEYWRAP', 402, 225],
  ['PBJ1 RESUME', 647, 210],
  ['GPL-3.0-ONLY', 877, 225],
];
for (const [label, bx, bw] of badges) {
  drawBox(og, W, Number(bx), 416, Number(bw), 52, [18, 30, 48], [56, 189, 248]);
  drawText(og, W, H, String(label), Number(bx) + 18, 434, 2, [224, 242, 254]);
}

drawText(og, W, H, 'PEERBOLT.PREMANSH.IN', 92, 520, 3, [148, 163, 184]);

fs.writeFileSync(path.join(publicDir, 'og-image.png'), encodePng(W, H, og));

// 3. Generate site.webmanifest
const manifest = {
  name: 'PeerBolt',
  short_name: 'PeerBolt',
  description: 'Offline-first, end-to-end encrypted LAN file & clipboard sharing built in Rust and Flutter.',
  start_url: '/',
  display: 'standalone',
  background_color: '#070a10',
  theme_color: '#0b63c5',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
  ],
};
fs.writeFileSync(
  path.join(publicDir, 'site.webmanifest'),
  JSON.stringify(manifest, null, 2) + '\n'
);

console.log('[generate-assets] Created og-image.png (1200x630), PNG icons, and site.webmanifest.');
