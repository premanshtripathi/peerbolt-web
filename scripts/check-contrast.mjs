// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cssPath = path.join(root, 'src', 'styles', 'global.css');
const distDir = path.join(root, 'dist');

const css = fs.readFileSync(cssPath, 'utf8');

/** @param {string} hex */
function parseHex(hex) {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) throw new Error(`Expected 6-digit hex, got ${hex}`);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

/** @param {number[]} rgb */
function relLuminance(rgb) {
  const [r, g, b] = rgb.map((ch) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/**
 * @param {number[]} fg
 * @param {number[]} bg
 */
function contrastRatio(fg, bg) {
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * @param {number[]} fg
 * @param {number} alpha
 * @param {number[]} bg
 */
function blend(fg, alpha, bg) {
  return [
    Math.round((fg[0] ?? 0) * alpha + (bg[0] ?? 0) * (1 - alpha)),
    Math.round((fg[1] ?? 0) * alpha + (bg[1] ?? 0) * (1 - alpha)),
    Math.round((fg[2] ?? 0) * alpha + (bg[2] ?? 0) * (1 - alpha)),
  ];
}

/** @param {string} selectorBlock */
function extractVars(selectorBlock) {
  /** @type {Record<string, string>} */
  const map = {};
  for (const m of selectorBlock.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    if (m[1] && m[2]) map[m[1]] = m[2].trim();
  }
  return map;
}

const lightMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
const darkMatch = css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/);
if (!lightMatch?.[1] || !darkMatch?.[1]) {
  console.error('[check-contrast] Could not locate :root light/dark token blocks in src/styles/global.css');
  process.exit(1);
}

const light = extractVars(lightMatch[1]);
const dark = extractVars(darkMatch[1]);

/** @type {string[]} */
const failures = [];

/**
 * @param {string} label
 * @param {number[]} fg
 * @param {number[]} bg
 * @param {number} minRatio
 */
function assertPair(label, fg, bg, minRatio = 4.5) {
  const ratio = contrastRatio(fg, bg);
  if (ratio < minRatio) {
    failures.push(`${label}: ${ratio.toFixed(2)}:1 (required >= ${minRatio}:1)`);
  }
}

for (const [modeName, tokens, badgeAlpha] of [
  /** @type {const} */ (['light', light, 0.08]),
  /** @type {const} */ (['dark', dark, 0.14]),
]) {
  const bgCanvas = parseHex(tokens['--bg-canvas'] ?? '');
  const bgSurface = parseHex(tokens['--bg-surface'] ?? '');
  const bgSubtle = parseHex(tokens['--bg-subtle'] ?? '');
  const textPrimary = parseHex(tokens['--text-primary'] ?? '');
  const textSecondary = parseHex(tokens['--text-secondary'] ?? '');
  const textMuted = parseHex(tokens['--text-muted'] ?? '');
  const accent = parseHex(tokens['--accent'] ?? '');

  assertPair(`${modeName} text-primary on bg-canvas`, textPrimary, bgCanvas);
  assertPair(`${modeName} text-secondary on bg-canvas`, textSecondary, bgCanvas);
  assertPair(`${modeName} text-muted on bg-canvas`, textMuted, bgCanvas);
  assertPair(`${modeName} text-muted on bg-surface`, textMuted, bgSurface);
  assertPair(`${modeName} text-muted on bg-subtle`, textMuted, bgSubtle);
  assertPair(`${modeName} accent on bg-canvas`, accent, bgCanvas);
  assertPair(`${modeName} accent on bg-surface`, accent, bgSurface);
  assertPair(`${modeName} accent on bg-subtle`, accent, bgSubtle);
  assertPair(`${modeName} accent on badge/bg-subtle`, accent, blend(accent, badgeAlpha, bgSubtle));
}

// Primary button gradient stops vs #ffffff text
const white = parseHex('#ffffff');
for (const stop of ['#0d47a1', '#0b63c5', '#0e7490']) {
  assertPair(`pb-btn-primary white on ${stop}`, white, parseHex(stop));
}

// SEO checks on dist/404.html & dist/index.html
const html404 = fs.readFileSync(path.join(distDir, '404.html'), 'utf8');
if (!/<meta\s+name="robots"\s+content="noindex,\s*nofollow"/i.test(html404)) {
  failures.push('dist/404.html missing <meta name="robots" content="noindex, nofollow">');
}
if (/rel="canonical"/i.test(html404)) {
  failures.push('dist/404.html must not emit rel="canonical"');
}

const htmlHome = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
if (!/property="og:image"[^>]+og-image\.png/i.test(htmlHome)) {
  failures.push('dist/index.html missing og:image pointing to og-image.png');
}

if (failures.length > 0) {
  console.error('[check-contrast] WCAG AA / SEO AUDIT FAILED:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('[check-contrast] PASS: All 21 Light/Dark token & button pairs clear WCAG 2.1 AA (>= 4.5:1) + SEO checks verified.');
