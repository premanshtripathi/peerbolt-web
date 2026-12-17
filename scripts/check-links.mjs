// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[check-links] dist/ does not exist.');
  process.exit(1);
}

/** @param {string} target */
function resolves(target) {
  const clean = target.split('#')[0]?.split('?')[0] ?? '';
  if (!clean || clean === '/') return fs.existsSync(path.join(distDir, 'index.html'));
  const rel = clean.replace(/^\/+/, '');
  return (
    fs.existsSync(path.join(distDir, rel)) ||
    fs.existsSync(path.join(distDir, rel, 'index.html')) ||
    fs.existsSync(path.join(distDir, `${rel}.html`))
  );
}

/** @type {string[]} */
const missing = [];

/** @param {string} dir */
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.endsWith('.html')) {
      const rel = path.relative(distDir, full);
      const html = fs.readFileSync(full, 'utf8');
      for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
        const target = m[1] ?? '';
        if (target.startsWith('//')) continue;
        if (!resolves(target)) {
          missing.push(`${rel} -> ${target}`);
        }
      }
    }
  }
}

walk(distDir);

const robotsPath = path.join(distDir, "robots.txt");
if (!fs.existsSync(robotsPath)) {
  missing.push("dist/robots.txt is missing");
} else {
  const robots = fs.readFileSync(robotsPath, "utf8");
  if (robots.includes("](")) {
    missing.push("dist/robots.txt contains corrupted Markdown link syntax ]( ");
  }
  if (!/^Sitemap:\s*https:\/\/[^\s\[\]()]+$/m.test(robots)) {
    missing.push("dist/robots.txt missing valid RFC 9309 Sitemap: https://... directive");
  }
}

if (missing.length > 0) {
  console.error('[check-links] BROKEN INTERNAL TARGETS:');
  for (const item of missing) console.error(`  - ${item}`);
  process.exit(1);
}

console.log('[check-links] PASS: All internal href/src targets resolve cleanly.');
