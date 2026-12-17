// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[check-csp] dist/ does not exist.');
  process.exit(1);
}

/** @type {string[]} */
const violations = [];

const headersPath = path.join(distDir, '_headers');
if (!fs.existsSync(headersPath)) {
  violations.push('dist/_headers is missing');
} else {
  const headersRaw = fs.readFileSync(headersPath, 'utf8');
  if (!/Content-Security-Policy:\s*default-src 'none';/i.test(headersRaw)) {
    violations.push('dist/_headers missing strict default-src none Content-Security-Policy');
  }
  if (!/X-Frame-Options:\s*DENY/i.test(headersRaw)) {
    violations.push('dist/_headers missing X-Frame-Options: DENY');
  }
}

/** @param {string} dir */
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
        violations.push(`${rel}: contains inline style attribute`);
      }
      if (/\son[a-z]+\s*=\s*["']/i.test(html)) {
        violations.push(`${rel}: contains inline DOM event handler attribute`);
      }
      if (/\s(?:href|src)\s*=\s*["']\s*(?:javascript:|data:text\/html)/i.test(html)) {
        violations.push(`${rel}: contains disallowed javascript: or data:text/html URI`);
      }

      const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
      for (const match of html.matchAll(scriptRegex)) {
        const attrs = match[1] ?? '';
        const body = match[2] ?? '';
        const isJsonLd = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
        const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);

        if (isJsonLd) {
          try {
            JSON.parse(body);
          } catch {
            violations.push(`${rel}: invalid JSON inside application/ld+json script`);
          }
          continue;
        }

        if (!srcMatch) {
          violations.push(`${rel}: contains inline executable <script> tag`);
          continue;
        }

        const src = srcMatch[1] ?? '';
        if (!src.startsWith('/') || src.startsWith('//')) {
          violations.push(`${rel}: script src must be same-origin relative path, got "${src}"`);
        }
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

console.log('[check-csp] PASS: Strict CSP, same-origin scripts, JSON-LD, URI schemes, and _headers verified.');
