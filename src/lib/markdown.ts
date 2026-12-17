// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import fs from 'node:fs';
import path from 'node:path';
import { Marked, Renderer, type Tokens } from 'marked';
import { SITE } from '../config/site';
import { renderMermaidDiagram } from './diagrams';

const DOCS_DIR = path.resolve(process.cwd(), 'src', 'docs-synced');

export interface TocItem {
  readonly id: string;
  readonly text: string;
  readonly depth: number;
}

export interface RenderedMarkdown {
  readonly html: string;
  readonly toc: readonly TocItem[];
  readonly title: string | null;
}

export interface RenderDocOptions {
  /** Posix directory where this document lives inside the upstream `peerbolt` repo ('docs' or ''). */
  readonly sourceDir: 'docs' | '';
  /** Strip the leading H1 from rendered HTML when the page template renders its own hero H1. */
  readonly stripFirstH1?: boolean;
  /** Shift heading levels down (e.g., 1 turns H1 -> H2, H2 -> H3) to preserve single-H1 outlines. */
  readonly headingOffset?: number;
  /** Prefix added to generated heading IDs to guarantee uniqueness across multi-doc pages. */
  readonly idPrefix?: string;
}

const INTERNAL_DOC_ROUTES: Readonly<Record<string, string>> = {
  'docs/ARCHITECTURE.md': '/architecture',
  'docs/PROTOCOL.md': '/architecture#protocol',
  'docs/CLI.md': '/docs/cli',
  'docs/BUILD_AND_DEV.md': '/docs/build',
  'docs/protocol.json': '/protocol.json',
  'docs/SECURITY_MODEL.md': '/security#model',
  'SECURITY.md': '/security',
  'docs/PRIVACY.md': '/privacy',
  'CLA.md': '/license#cla',
  'LICENSE': '/license',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '&#10;');
}

function stripMarkdownSyntax(raw: string): string {
  return raw
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~]+/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

function isSafeExternalOrAnchorUrl(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

function rewriteHref(rawHref: string, sourceDir: 'docs' | ''): string {
  const trimmed = rawHref.trim();
  if (!trimmed) return '#';

  // Block dangerous schemes (javascript:, data:, vbscript:, etc.)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return isSafeExternalOrAnchorUrl(trimmed) ? trimmed : '#';
  }
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return trimmed;
  }

  const hashIdx = trimmed.indexOf('#');
  const rawPath = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '';

  const resolved = path.posix.normalize(
    sourceDir ? path.posix.join(sourceDir, rawPath) : rawPath
  );
  const cleanRel = resolved.replace(/^\.\/+/, '').replace(/^(\.\.\/)+/, '');

  const mapped = INTERNAL_DOC_ROUTES[cleanRel];
  if (mapped) {
    return hash && !mapped.includes('#') ? `${mapped}#${hash}` : mapped;
  }

  return `${SITE.repoUrl}/blob/main/${cleanRel}${hash ? `#${hash}` : ''}`;
}

/**
 * Escapes unescaped `|` characters inside inline backtick code spans on GFM table rows
 * so `||` concatenation operators in PROTOCOL.md never split table columns (P0-DOC-01).
 */
function escapePipesInTableCodeSpans(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  let inFence = false;

  const fixed = lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence || !/^\s*\|/.test(line)) {
      return line;
    }

    let out = '';
    let i = 0;
    while (i < line.length) {
      if (line[i] === '`') {
        let ticks = 0;
        while (i + ticks < line.length && line[i + ticks] === '`') ticks += 1;
        const delim = '`'.repeat(ticks);
        const closeIdx = line.indexOf(delim, i + ticks);
        if (closeIdx !== -1) {
          const inner = line.slice(i + ticks, closeIdx);
          const escapedInner = inner.replace(/(?<!\\)\|/g, '\\|');
          out += delim + escapedInner + delim;
          i = closeIdx + ticks;
          continue;
        }
      }
      out += line[i] ?? '';
      i += 1;
    }
    return out;
  });

  return fixed.join('\n');
}

export function renderSyncedMarkdown(
  filename: string,
  options: RenderDocOptions
): RenderedMarkdown {
  const fullPath = path.join(DOCS_DIR, filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const preprocessed = escapePipesInTableCodeSpans(raw);

  const toc: TocItem[] = [];
  const usedIds = new Map<string, number>();
  const headingOffset = options.headingOffset ?? 0;
  const idPrefix = options.idPrefix ? `${options.idPrefix}-` : '';
  let capturedTitle: string | null = null;
  let strippedFirstH1 = false;

  const renderer = new Renderer();

  renderer.heading = function (token: Tokens.Heading): string {
    const plain = stripMarkdownSyntax(token.text);
    const renderedInline = this.parser.parseInline(token.tokens);

    if (token.depth === 1 && capturedTitle === null) {
      capturedTitle = plain;
      if (options.stripFirstH1 && !strippedFirstH1) {
        strippedFirstH1 = true;
        return '';
      }
    }

    const level = Math.min(6, Math.max(2, token.depth + headingOffset));
    const baseSlug = `${idPrefix}${slugify(plain)}`;
    const seen = usedIds.get(baseSlug) ?? 0;
    usedIds.set(baseSlug, seen + 1);
    const id = seen === 0 ? baseSlug : `${baseSlug}-${seen + 1}`;

    if (level === 2 || level === 3) {
      toc.push({ id, text: plain, depth: level });
    }

    return `<h${level} id="${id}" class="pb-doc-heading"><a class="pb-heading-anchor" href="#${id}" aria-label="Link to ${escapeAttr(plain)}">#</a>${renderedInline}</h${level}>\n`;
  };

  renderer.code = function (token: Tokens.Code): string {
    const lang = (token.lang ?? '').trim().toLowerCase();
    if (lang === 'mermaid') {
      return renderMermaidDiagram(token.text);
    }

    const displayLang = lang || 'text';
    const escapedCode = escapeHtml(token.text);
    const copyPayload = escapeAttr(token.text);
    return (
      `<div class="pb-doc-code">` +
      `<div class="pb-doc-code-bar">` +
      `<span class="pb-doc-code-lang">${escapeHtml(displayLang)}</span>` +
      `<button type="button" class="pb-copy-btn" data-copy-text="${copyPayload}" aria-label="Copy ${escapeAttr(displayLang)} code block">Copy</button>` +
      `</div>` +
      `<pre><code>${escapedCode}</code></pre>` +
      `</div>\n`
    );
  };

  renderer.table = function (token: Tokens.Table): string {
    const headerRow = token.header
      .map((cell, idx) => {
        const align = token.align[idx] ?? null;
        const cls = align ? ` class="pb-align-${align}"` : '';
        return `<th${cls}>${this.parser.parseInline(cell.tokens)}</th>`;
      })
      .join('');

    const bodyRows = token.rows
      .map((row) => {
        const cols = row
          .map((cell, idx) => {
            const align = token.align[idx] ?? null;
            const cls = align ? ` class="pb-align-${align}"` : '';
            return `<td${cls}>${this.parser.parseInline(cell.tokens)}</td>`;
          })
          .join('');
        return `<tr>${cols}</tr>`;
      })
      .join('');

    return `<div class="pb-table-wrap"><table><thead><tr>${headerRow}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`;
  };

  renderer.link = function (token: Tokens.Link): string {
    const safeHref = rewriteHref(token.href ?? '', options.sourceDir);
    const text = this.parser.parseInline(token.tokens);
    const titleAttr = token.title ? ` title="${escapeAttr(token.title)}"` : '';
    const isExternal = /^https?:\/\//i.test(safeHref);
    const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeAttr(safeHref)}"${titleAttr}${externalAttrs}>${text}</a>`;
  };

  renderer.blockquote = function (token: Tokens.Blockquote): string {
    const inner = this.parser.parse(token.tokens);
    if (/^\s*<p><strong>(?:Security Warning|Warning|Caution|Important)/i.test(inner)) {
      return `<blockquote class="pb-callout pb-callout-warning">${inner}</blockquote>\n`;
    }
    if (/^\s*<p><strong>(?:Note|Tip|Summary)/i.test(inner)) {
      return `<blockquote class="pb-callout pb-callout-info">${inner}</blockquote>\n`;
    }
    return `<blockquote>${inner}</blockquote>\n`;
  };

  // Strict sanitization: disallow arbitrary raw HTML injection from Markdown sources (P1-SEC-02).
  renderer.html = function (token: Tokens.HTML | Tokens.Tag): string {
    const trimmed = token.text.trim();
    if (/^<br\s*\/?>$/i.test(trimmed)) {
      return '<br />';
    }
    return escapeHtml(token.text);
  };

  const parser = new Marked({ gfm: true, breaks: false, renderer });
  const html = parser.parse(preprocessed, { async: false });

  return { html, toc, title: capturedTitle };
}
