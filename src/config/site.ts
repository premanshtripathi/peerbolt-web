// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

export const SITE = {
  name: 'PeerBolt',
  tagline: 'Offline-first, end-to-end encrypted LAN file & clipboard sharing.',
  description:
    'Transfer files, nested folders, and clipboard items at full local network speed across Android, Linux, Windows, and macOS. Zero cloud relays, zero accounts, Noise Protocol E2EE, and BLAKE3 integrity.',
  siteUrl: (import.meta.env.PUBLIC_SITE_URL || 'https://peerbolt.premansh.in').replace(/\/+$/, ''),
  repoUrl: (import.meta.env.PUBLIC_REPO_URL || 'https://github.com/premanshtripathi/peerbolt').replace(/\/+$/, ''),
  authorName: 'Premansh Tripathi',
  authorUrl: 'https://premansh.in',
  contactEmail: 'premanshtripathi@gmail.com',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=in.premansh.peerbolt',
  licenseName: 'GNU GPLv3 (GPL-3.0-only)',
} as const;
