// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

const siteUrl = process.env.PUBLIC_SITE_URL || 'https://peerbolt.premansh.in';
const buildDate = new Date().toISOString();

export default defineConfig({
  site: siteUrl,
  output: 'static',
  trailingSlash: 'never',
  compressHTML: true,
  integrations: [
    sitemap({
      serialize(item) {
        return { ...item, lastmod: buildDate };
      },
    }),
  ],
  build: {
    inlineStylesheets: 'never',
  },
  markdown: {
    syntaxHighlight: false,
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      // Prevent Vite/Astro from inlining small JS/CSS chunks so strict `script-src 'self'` CSP passes.
      assetsInlineLimit: 0,
    },
  },
});
