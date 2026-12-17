// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { SITE } from '../config/site';

const DOCS_DIR = path.resolve(process.cwd(), 'src', 'docs-synced');

const INTERNAL_DOC_ROUTES: Readonly<Record<string, string>> = {
  'PRIVACY.md': '/privacy',
  'docs/PRIVACY.md': '/privacy',
  'SECURITY.md': '/security',
  '../SECURITY.md': '/security',
  'SECURITY_MODEL.md': '/security#model',
  'docs/SECURITY_MODEL.md': '/security#model',
  'ARCHITECTURE.md': '/architecture',
  'docs/ARCHITECTURE.md': '/architecture',
  'PROTOCOL.md': '/architecture#protocol',
  'docs/PROTOCOL.md': '/architecture#protocol',
  'LICENSE': '/license',
  '../LICENSE': '/license',
  'CLA.md': '/license#cla',
  '../CLA.md': '/license#cla',
};

function rewriteHref(href: string): string {
  if (/^(?:https?:|mailto:|#)/i.test(href)) {
    return href;
  }
  const [rawPath = '', hash] = href.split('#');
  const normalized = rawPath.replace(/^\.\//, '');
  const mapped = INTERNAL_DOC_ROUTES[normalized];
  if (mapped) {
    return hash && !mapped.includes('#') ? `${mapped}#${hash}` : mapped;
  }
  const repoRel = normalized.replace(/^\.\.\//, '');
  return `${SITE.repoUrl}/blob/main/${repoRel}${hash ? `#${hash}` : ''}`;
}

export function renderSyncedMarkdown(filename: string): string {
  const fullPath = path.join(DOCS_DIR, filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const html = marked.parse(raw, { async: false, gfm: true, breaks: false });

  // Rewrite relative doc links and strip any inline style attributes to guarantee strict CSP compliance.
  return html
    .replace(/\shref="([^"]+)"/g, (_match, href: string) => ` href="${rewriteHref(href)}"`)
    .replace(/\sstyle="[^"]*"/gi, '');
}
