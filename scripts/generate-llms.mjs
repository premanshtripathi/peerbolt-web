// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const syncedDir = path.join(root, 'src', 'docs-synced');
const publicDir = path.join(root, 'public');
const publicDocsDir = path.join(publicDir, 'docs');

fs.mkdirSync(publicDocsDir, { recursive: true });

// 1. Publish clean raw Markdown endpoints & protocol.json & LICENSE.txt
/** @type {readonly [string, string][]} */
const PUBLIC_COPIES = [
  ['ARCHITECTURE.md', 'docs/architecture.md'],
  ['PROTOCOL.md', 'docs/protocol.md'],
  ['CLI.md', 'docs/cli.md'],
  ['BUILD_AND_DEV.md', 'docs/build.md'],
  ['SECURITY_MODEL.md', 'docs/security-model.md'],
  ['SECURITY.md', 'docs/security.md'],
  ['PRIVACY.md', 'docs/privacy.md'],
  ['CLA.md', 'docs/cla.md'],
  ['protocol.json', 'protocol.json'],
];

for (const [srcName, dstRel] of PUBLIC_COPIES) {
  const src = path.join(syncedDir, srcName);
  if (!fs.existsSync(src)) {
    console.error(`[generate-llms] Missing synced doc: ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(publicDir, dstRel));
}

const licensePath = path.join(root, 'LICENSE');
if (fs.existsSync(licensePath)) {
  fs.copyFileSync(licensePath, path.join(publicDir, 'LICENSE.txt'));
}

// 2. Write synchronized concise public/llms.txt
const releases = JSON.parse(
  fs.readFileSync(path.join(root, 'src', 'data', 'releases.json'), 'utf8')
);

const llmsTxt = `# PeerBolt

> Offline-first, end-to-end encrypted, high-throughput cross-platform LAN file and clipboard sharing built with a pure-Rust engine and Flutter client for Android, Linux, Windows, and macOS.

- Website: [https://peerbolt.premansh.in](https://peerbolt.premansh.in)
- Source Code: [https://github.com/premanshtripathi/peerbolt](https://github.com/premanshtripathi/peerbolt)
- Current Release: ${releases.version} (${releases.channel})
- License: GNU General Public License v3.0 (GPL-3.0-only) with Non-Exclusive CLA
- Author: Premansh Tripathi ([https://premansh.in](https://premansh.in))

## Core Facts
- Transport: Direct P2P over Wi-Fi LAN, Hotspot, Ethernet, or USB Tethering (TCP 41330-41349, UDP 41318, mDNS 5353). Zero cloud relay servers and zero user accounts.
- Cryptography: Noise_XX (primary) and Noise_NNpsk0 (parallel data & 120s rejoin) over X25519 with AES-256-GCM or ChaCha20-Poly1305 AEAD, commit-before-reveal SAS (6-digit + 4-word BIP-39), and streaming BLAKE3 subtree verification.
- Storage & Safety: Fail-closed 4-OS hardware keywrap (Android Keystore, Windows DPAPI, macOS Keychain, Linux Secret Service libsecret), Android SAF zero-copy I/O, cap-std path-traversal defense, PBJ1 CRC32C crash-safe resumption, and bounded Zstd decompression (4 MiB window cap).
- Privacy: Zero required data collection; optional anonymous stats are OFF by default (7 coarse buckets only) and removable at compile time (\`DISABLE_TELEMETRY=true\`, Cargo \`disable-telemetry\`).

## Web Pages
- Home: [https://peerbolt.premansh.in/](https://peerbolt.premansh.in/)
- Downloads & Checksums: [https://peerbolt.premansh.in/downloads](https://peerbolt.premansh.in/downloads)
- Documentation Hub: [https://peerbolt.premansh.in/docs](https://peerbolt.premansh.in/docs)
- Quick Start Guide: [https://peerbolt.premansh.in/docs/getting-started](https://peerbolt.premansh.in/docs/getting-started)
- Troubleshooting & Ports: [https://peerbolt.premansh.in/docs/troubleshooting](https://peerbolt.premansh.in/docs/troubleshooting)
- Architecture & Wire Protocol v1: [https://peerbolt.premansh.in/architecture](https://peerbolt.premansh.in/architecture)
- CLI Reference: [https://peerbolt.premansh.in/docs/cli](https://peerbolt.premansh.in/docs/cli)
- Build, Packaging & Kill Switches: [https://peerbolt.premansh.in/docs/build](https://peerbolt.premansh.in/docs/build)
- Benchmarks: [https://peerbolt.premansh.in/benchmarks](https://peerbolt.premansh.in/benchmarks)
- Comparison (vs LocalSend, Quick Share, PairDrop): [https://peerbolt.premansh.in/compare](https://peerbolt.premansh.in/compare)
- Security Policy & Threat Model: [https://peerbolt.premansh.in/security](https://peerbolt.premansh.in/security)
- Privacy Policy: [https://peerbolt.premansh.in/privacy](https://peerbolt.premansh.in/privacy)
- License (GPLv3 & CLA): [https://peerbolt.premansh.in/license](https://peerbolt.premansh.in/license)
- Install Guides:
  - Android: [https://peerbolt.premansh.in/install/android](https://peerbolt.premansh.in/install/android)
  - Linux: [https://peerbolt.premansh.in/install/linux](https://peerbolt.premansh.in/install/linux)
  - Windows: [https://peerbolt.premansh.in/install/windows](https://peerbolt.premansh.in/install/windows)
  - macOS: [https://peerbolt.premansh.in/install/macos](https://peerbolt.premansh.in/install/macos)

## Machine-Readable & Raw Markdown Endpoints
- Full Technical Reference: [https://peerbolt.premansh.in/llms-full.txt](https://peerbolt.premansh.in/llms-full.txt)
- Wire Protocol Schema (JSON): [https://peerbolt.premansh.in/protocol.json](https://peerbolt.premansh.in/protocol.json)
- Signed Update Manifest: [https://peerbolt.premansh.in/updates.json](https://peerbolt.premansh.in/updates.json)
- RFC 9116 Security Contact: [https://peerbolt.premansh.in/.well-known/security.txt](https://peerbolt.premansh.in/.well-known/security.txt)
- Raw Architecture Spec: [https://peerbolt.premansh.in/docs/architecture.md](https://peerbolt.premansh.in/docs/architecture.md)
- Raw Wire Protocol v1 Spec: [https://peerbolt.premansh.in/docs/protocol.md](https://peerbolt.premansh.in/docs/protocol.md)
- Raw CLI Reference: [https://peerbolt.premansh.in/docs/cli.md](https://peerbolt.premansh.in/docs/cli.md)
- Raw Build & Packager Guide: [https://peerbolt.premansh.in/docs/build.md](https://peerbolt.premansh.in/docs/build.md)
- Raw Security Model: [https://peerbolt.premansh.in/docs/security-model.md](https://peerbolt.premansh.in/docs/security-model.md)
- Raw Privacy Policy: [https://peerbolt.premansh.in/docs/privacy.md](https://peerbolt.premansh.in/docs/privacy.md)
- Verbatim GPLv3 License: [https://peerbolt.premansh.in/LICENSE.txt](https://peerbolt.premansh.in/LICENSE.txt)
`;

fs.writeFileSync(path.join(publicDir, 'llms.txt'), llmsTxt);

// 3. Auto-generate comprehensive public/llms-full.txt from authoritative synced docs
/** @param {string} name */
const readDoc = (name) => fs.readFileSync(path.join(syncedDir, name), 'utf8').trim();

const sections = [
  `# PeerBolt — Complete Authoritative Technical Reference (llms-full.txt)

Canonical Website: [https://peerbolt.premansh.in](https://peerbolt.premansh.in)
Source Repository: [https://github.com/premanshtripathi/peerbolt](https://github.com/premanshtripathi/peerbolt)
Version: ${releases.version} (${releases.channel})
Author: Premansh Tripathi ([https://premansh.in](https://premansh.in))
License: GNU GPLv3 (GPL-3.0-only) with Non-Exclusive CLA
Network Ports: TCP 41330-41349 (Encrypted Control/Data), UDP 41318 (LAN Beacon PBB1), UDP 5353 (mDNS)

## Verified Local Micro-Benchmarks (Intel Core i7-13700HX, Ubuntu Linux, peerbolt bench -l 128 -s 500 -c 4)
- BLAKE3 subtree hashing: 4.76 GB/s
- Noise RecordSession AEAD (RingResolver): 1.73 GB/s (vs 0.73 GB/s pure-Rust DefaultResolver)
- 128 MiB large-file transfer (4 TCP streams, loopback 127.0.0.1): 1,590 - 1,801 MB/s
- 500 small files packed stream (PACK_BLOCK, loopback 127.0.0.1): 230.65 MB/s (14,153 files/s)

## Factual Comparison Summary
- vs LocalSend: PeerBolt adds multi-stream TCP, PBJ1 CRC32C crash-safe resumption, commit-before-reveal Noise_XX SAS, fail-closed 4-OS hardware keywrap, and PACK_BLOCK small-file streaming. LocalSend currently ships iOS; PeerBolt iOS app is not yet released.
- vs Google Quick Share: PeerBolt is fully open-source (GPLv3), requires zero accounts, and supports native Linux and macOS alongside Android and Windows.
- vs PairDrop / Snapdrop: PairDrop needs zero installation in a browser; PeerBolt requires installation but removes browser memory limits, removes public WebRTC signaling/STUN servers, and supports multi-GB crash-resumable folder transfers.`,
  `---\n\n# SECTION 1: ARCHITECTURE (docs/ARCHITECTURE.md)\n\n${readDoc('ARCHITECTURE.md')}`,
  `---\n\n# SECTION 2: WIRE PROTOCOL V1 (docs/PROTOCOL.md)\n\n${readDoc('PROTOCOL.md')}`,
  `---\n\n# SECTION 3: CLI REFERENCE (docs/CLI.md)\n\n${readDoc('CLI.md')}`,
  `---\n\n# SECTION 4: SECURITY MODEL (docs/SECURITY_MODEL.md)\n\n${readDoc('SECURITY_MODEL.md')}`,
  `---\n\n# SECTION 5: PRIVACY POLICY (docs/PRIVACY.md)\n\n${readDoc('PRIVACY.md')}`,
  `---\n\n# SECTION 6: BUILD, PACKAGING & KILL SWITCHES (docs/BUILD_AND_DEV.md)\n\n${readDoc('BUILD_AND_DEV.md')}`,
];

const fullText = sections.join('\n\n') + '\n';
fs.writeFileSync(path.join(publicDir, 'llms-full.txt'), fullText);

console.log(
  `[generate-llms] Published ${PUBLIC_COPIES.length} raw assets + LICENSE.txt, llms.txt, and llms-full.txt (${(Buffer.byteLength(fullText) / 1024).toFixed(1)} KiB).`
);
