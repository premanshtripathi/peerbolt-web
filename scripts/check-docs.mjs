// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[check-docs] dist/ does not exist.');
  process.exit(1);
}

/** @type {string[]} */
const errors = [];

const BROKEN_GITHUB_LINKS = [
  'blob/main/protocol.json',
  'blob/main/CLI.md',
  'blob/main/BUILD_AND_DEV.md',
];

/** @param {string} dir */
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.endsWith('.html')) {
      const rel = path.relative(distDir, full);
      const html = fs.readFileSync(full, 'utf8');

      // 1. Exactly one <h1> per page
      const h1Count = (html.match(/<h1\b/gi) ?? []).length;
      if (h1Count !== 1) {
        errors.push(`${rel}: expected exactly 1 <h1>, found ${h1Count}`);
      }

      // 2. Zero raw Mermaid DSL blocks
      if (/class="[^"]*language-mermaid[^"]*"/i.test(html)) {
        errors.push(`${rel}: contains unrendered language-mermaid code block`);
      }

      // 3. Zero broken root-relative GitHub doc links
      for (const bad of BROKEN_GITHUB_LINKS) {
        if (html.includes(bad)) {
          errors.push(`${rel}: contains 404 GitHub link "${bad}"`);
        }
      }

      // 4. Every pb-doc-heading must carry an id attribute
      for (const m of html.matchAll(/<h[2-6]\b([^>]*)>/gi)) {
        const attrs = m[1] ?? '';
        if (attrs.includes('pb-doc-heading') && !/\bid="[^"]+"/i.test(attrs)) {
          errors.push(`${rel}: pb-doc-heading missing id attribute`);
        }
      }
    }
  }
}

walk(distDir);

// 5. Verify P0-DOC-01 cryptographic formulas survived GFM table parsing intact
const archHtml = fs.readFileSync(path.join(distDir, 'architecture', 'index.html'), 'utf8');
const requiredFormulas = [
  '|| static_pub || epoch_be',
  '|| normalized_wire_path || size || mtime_ns',
];
for (const formula of requiredFormulas) {
  if (!archHtml.includes(formula)) {
    errors.push(`architecture/index.html: missing expected formula fragment "${formula}" (table pipe truncation!)`);
  }
}

// 6. Verify all 3 SVG diagrams rendered on /architecture
const diagramCount = (archHtml.match(/class="pb-diagram"/g) ?? []).length;
if (diagramCount !== 3) {
  errors.push(`architecture/index.html: expected 3 static SVG diagrams, found ${diagramCount}`);
}

if (errors.length > 0) {
  console.error('[check-docs] DOCS INTEGRITY AUDIT FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log('[check-docs] PASS: Single H1 per page, 3 SVG diagrams, intact || formulas, heading IDs, and valid doc links.');
