// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[check-csp] dist/ does not exist.');
  process.exit(1);
}

const violations = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.endsWith('.html')) {
      const rel = path.relative(distDir, full);
      const html = fs.readFileSync(full, 'utf8');

      if (/<style\b/i.test(html)) {
        violations.push(`${rel}: contains inline <style> tag`);
      }
      if (/\sstyle\s*=\s*["']/i.test(html)) {
        violations.push(`${rel}: contains inline style="..." attribute`);
      }
      const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
      for (const tag of scriptTags) {
        const hasSrc = /\bsrc\s*=/i.test(tag);
        const isJsonLd = /\btype\s*=\s*["']application\/ld\+json["']/i.test(tag);
        if (!hasSrc && !isJsonLd) {
          violations.push(`${rel}: contains inline executable script tag: ${tag}`);
        }
      }
      if (/\son[a-z]+\s*=\s*["']/i.test(html)) {
        violations.push(`${rel}: contains inline DOM event handler attribute`);
      }
    }
  }
}

walk(distDir);

if (violations.length > 0) {
  console.error('[check-csp] STRICT CSP AUDIT FAILED:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log('[check-csp] PASS: Zero inline scripts, inline styles, or event handlers across dist/**/*.html.');
