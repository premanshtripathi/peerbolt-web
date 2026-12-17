// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const peerboltRepo = path.resolve(root, process.env.PEERBOLT_REPO_PATH || '../peerbolt');
const outDir = path.join(root, 'src', 'docs-synced');

/** @type {readonly [string, string][]} */
const FILES = [
  ['docs/PRIVACY.md', 'PRIVACY.md'],
  ['docs/SECURITY_MODEL.md', 'SECURITY_MODEL.md'],
  ['docs/ARCHITECTURE.md', 'ARCHITECTURE.md'],
  ['docs/PROTOCOL.md', 'PROTOCOL.md'],
  ['docs/CLI.md', 'CLI.md'],
  ['docs/BUILD_AND_DEV.md', 'BUILD_AND_DEV.md'],
  ['docs/protocol.json', 'protocol.json'],
  ['SECURITY.md', 'SECURITY.md'],
  ['CLA.md', 'CLA.md'],
];

if (!fs.existsSync(peerboltRepo)) {
  console.error(`[sync-docs] PeerBolt repo not found at ${peerboltRepo}`);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
for (const [srcRel, dstName] of FILES) {
  const src = path.join(peerboltRepo, srcRel);
  if (!fs.existsSync(src)) {
    console.error(`[sync-docs] Missing source file: ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(outDir, dstName));
}

console.log(`[sync-docs] Synced ${FILES.length} authoritative files -> src/docs-synced/`);
execFileSync(process.execPath, [path.join(root, 'scripts', 'generate-llms.mjs')], {
  stdio: 'inherit',
});
