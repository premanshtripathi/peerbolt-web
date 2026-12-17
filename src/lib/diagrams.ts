// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Static, theme-aware, zero-inline-style SVG diagrams replacing raw Mermaid blocks
 * in ARCHITECTURE.md and PROTOCOL.md so strict `style-src 'self'` CSP stays green.
 */

function wrapDiagram(caption: string, svg: string): string {
  return `<figure class="pb-diagram">${svg}<figcaption class="pb-diagram-caption">${caption}</figcaption></figure>`;
}

const CRATE_GRAPH_SVG = `<svg viewBox="0 0 760 330" role="img" aria-label="PeerBolt Rust workspace 9-crate dependency graph" class="pb-diagram-svg">
  <defs>
    <marker id="pb-arrow-crate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" class="pb-svg-arrow-head" />
    </marker>
  </defs>

  <text x="16" y="22" class="pb-svg-tier">ENTRYPOINTS</text>
  <text x="16" y="106" class="pb-svg-tier">COORDINATOR</text>
  <text x="16" y="190" class="pb-svg-tier">SUBSYSTEMS</text>
  <text x="16" y="274" class="pb-svg-tier">FOUNDATION</text>

  <!-- Tier 1: Entrypoints -->
  <rect x="135" y="12" width="165" height="50" rx="10" class="pb-svg-node" />
  <text x="217" y="34" text-anchor="middle" class="pb-svg-title">pb-ffi</text>
  <text x="217" y="51" text-anchor="middle" class="pb-svg-sub">Flutter / Native Bridge</text>

  <rect x="330" y="12" width="165" height="50" rx="10" class="pb-svg-node" />
  <text x="412" y="34" text-anchor="middle" class="pb-svg-title">pb-cli</text>
  <text x="412" y="51" text-anchor="middle" class="pb-svg-sub">Headless CLI &amp; Bench</text>

  <rect x="525" y="12" width="185" height="50" rx="10" class="pb-svg-node" />
  <text x="617" y="34" text-anchor="middle" class="pb-svg-title">pb-testkit</text>
  <text x="617" y="51" text-anchor="middle" class="pb-svg-sub">Chaos &amp; Wire Fuzzing</text>

  <!-- Tier 2: Coordinator -->
  <rect x="295" y="96" width="235" height="50" rx="10" class="pb-svg-node-accent" />
  <text x="412" y="118" text-anchor="middle" class="pb-svg-title-accent">pb-core</text>
  <text x="412" y="135" text-anchor="middle" class="pb-svg-sub">Session Engine &amp; Trust Policy</text>

  <!-- Tier 3: Subsystems -->
  <rect x="135" y="180" width="165" height="50" rx="10" class="pb-svg-node" />
  <text x="217" y="202" text-anchor="middle" class="pb-svg-title">pb-net</text>
  <text x="217" y="219" text-anchor="middle" class="pb-svg-sub">mDNS, UDP PBB1, TCP</text>

  <rect x="330" y="180" width="165" height="50" rx="10" class="pb-svg-node" />
  <text x="412" y="202" text-anchor="middle" class="pb-svg-title">pb-transfer</text>
  <text x="412" y="219" text-anchor="middle" class="pb-svg-sub">Dual-Lane Scheduler</text>

  <rect x="525" y="180" width="185" height="50" rx="10" class="pb-svg-node" />
  <text x="617" y="202" text-anchor="middle" class="pb-svg-title">pb-storage</text>
  <text x="617" y="219" text-anchor="middle" class="pb-svg-sub">cap-std, SAF, PBJ1</text>

  <!-- Tier 4: Foundations -->
  <rect x="200" y="264" width="195" height="52" rx="10" class="pb-svg-node-accent" />
  <text x="297" y="286" text-anchor="middle" class="pb-svg-title-accent">pb-crypto</text>
  <text x="297" y="303" text-anchor="middle" class="pb-svg-sub">Noise_XX, BLAKE3, Keywrap</text>

  <rect x="430" y="264" width="195" height="52" rx="10" class="pb-svg-node-accent" />
  <text x="527" y="286" text-anchor="middle" class="pb-svg-title-accent">pb-proto</text>
  <text x="527" y="303" text-anchor="middle" class="pb-svg-sub">Frozen v1 Wire Framing</text>

  <!-- Edges: Entrypoints -> pb-core -->
  <path d="M 217 62 L 365 95" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 412 62 L 412 94" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 617 62 L 460 95" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />

  <!-- Edges: pb-core -> Subsystems -->
  <path d="M 355 146 L 235 178" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 412 146 L 412 178" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 470 146 L 595 178" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />

  <!-- Edge: pb-transfer -> pb-storage -->
  <path d="M 495 205 L 523 205" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />

  <!-- Edges: Subsystems -> Foundations -->
  <path d="M 217 230 L 265 262" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 412 230 L 340 262" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 412 230 L 485 262" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 617 230 L 560 262" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
  <path d="M 395 290 L 428 290" class="pb-svg-edge" marker-end="url(#pb-arrow-crate)" />
</svg>`;

const PROTOCOL_LAYERS_SVG = `<svg viewBox="0 0 760 356" role="img" aria-label="PeerBolt v1 five-layer wire protocol stack from session state machine down to TCP path racing" class="pb-diagram-svg">
  <defs>
    <marker id="pb-arrow-layer" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" class="pb-svg-arrow-head" />
    </marker>
  </defs>

  <rect x="24" y="14" width="712" height="50" rx="10" class="pb-svg-node-accent" />
  <text x="44" y="44" class="pb-svg-badge">L4</text>
  <text x="84" y="36" class="pb-svg-title-accent">Session &amp; Transfer State Machine</text>
  <text x="84" y="53" class="pb-svg-sub">OFFER, OFFER_REPLY, MANIFEST_PAGE, FILE_CHUNK, PACK_BLOCK, VERIFY, SESSION_END</text>

  <path d="M 380 64 L 380 78" class="pb-svg-edge" marker-end="url(#pb-arrow-layer)" />

  <rect x="24" y="82" width="712" height="50" rx="10" class="pb-svg-node" />
  <text x="44" y="112" class="pb-svg-badge">L3</text>
  <text x="84" y="104" class="pb-svg-title">20-Byte Encrypted Frame Header + CBOR / Raw Payload</text>
  <text x="84" y="121" class="pb-svg-sub">Bounded frames (&lt;= 4 MiB) · Adaptive Zstd with 4 MiB receiver window cap (log 22)</text>

  <path d="M 380 132 L 380 146" class="pb-svg-edge" marker-end="url(#pb-arrow-layer)" />

  <rect x="24" y="150" width="712" height="50" rx="10" class="pb-svg-node" />
  <text x="44" y="180" class="pb-svg-badge">L2</text>
  <text x="84" y="172" class="pb-svg-title">Noise Transport Record Layer</text>
  <text x="84" y="189" class="pb-svg-sub">&lt;= 65,535 B ciphertext (65,519 B plaintext + 16 B AES-256-GCM / ChaCha20-Poly1305 tag)</text>

  <path d="M 380 200 L 380 214" class="pb-svg-edge" marker-end="url(#pb-arrow-layer)" />

  <rect x="24" y="218" width="712" height="50" rx="10" class="pb-svg-node-accent" />
  <text x="44" y="248" class="pb-svg-badge">L1</text>
  <text x="84" y="240" class="pb-svg-title-accent">64-Byte Pre-Handshake Hello (PBH1) + Noise_XX / Noise_NNpsk0</text>
  <text x="84" y="257" class="pb-svg-sub">Prologue-bound hello, commit-before-reveal SAS, 120s PSK parallel &amp; rejoin streams</text>

  <path d="M 380 268 L 380 282" class="pb-svg-edge" marker-end="url(#pb-arrow-layer)" />

  <rect x="24" y="286" width="712" height="50" rx="10" class="pb-svg-node" />
  <text x="44" y="316" class="pb-svg-badge">L0</text>
  <text x="84" y="308" class="pb-svg-title">Direct LAN TCP Transport (Port 41330)</text>
  <text x="84" y="325" class="pb-svg-sub">50 ms staggered candidate path racing · Zero cloud relay servers</text>
</svg>`;

const SESSION_STATE_SVG = `<svg viewBox="0 0 760 318" role="img" aria-label="PeerBolt session lifecycle state diagram including pause and 120-second reconnect paths" class="pb-diagram-svg">
  <defs>
    <marker id="pb-arrow-state" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" class="pb-svg-arrow-head" />
    </marker>
  </defs>

  <!-- Row 1: Discover -> Connect -> Handshake -> Offer -> Manifest -->
  <rect x="16" y="24" width="126" height="54" rx="10" class="pb-svg-node" />
  <text x="79" y="47" text-anchor="middle" class="pb-svg-title">Discover</text>
  <text x="79" y="64" text-anchor="middle" class="pb-svg-sub">PBB1 / mDNS / QR</text>

  <path d="M 142 51 L 164 51" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="166" y="24" width="126" height="54" rx="10" class="pb-svg-node" />
  <text x="229" y="47" text-anchor="middle" class="pb-svg-title">Connect</text>
  <text x="229" y="64" text-anchor="middle" class="pb-svg-sub">50ms Race + PBH1</text>

  <path d="M 292 51 L 314 51" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="316" y="24" width="132" height="54" rx="10" class="pb-svg-node-accent" />
  <text x="382" y="47" text-anchor="middle" class="pb-svg-title-accent">Handshake</text>
  <text x="382" y="64" text-anchor="middle" class="pb-svg-sub">Noise_XX + SAS</text>

  <path d="M 448 51 L 470 51" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="472" y="24" width="126" height="54" rx="10" class="pb-svg-node" />
  <text x="535" y="47" text-anchor="middle" class="pb-svg-title">Offer</text>
  <text x="535" y="64" text-anchor="middle" class="pb-svg-sub">0x01 / 0x02 Reply</text>

  <path d="M 598 51 L 620 51" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="622" y="24" width="122" height="54" rx="10" class="pb-svg-node" />
  <text x="683" y="47" text-anchor="middle" class="pb-svg-title">Manifest</text>
  <text x="683" y="64" text-anchor="middle" class="pb-svg-sub">0x03 / 0x04 ACK</text>

  <!-- Connector down from Manifest to Stream -->
  <path d="M 683 78 L 683 102 L 210 102 L 210 124" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <!-- Row 2: Stream -> Verify -> Finish -->
  <rect x="115" y="126" width="190" height="58" rx="10" class="pb-svg-node-accent" />
  <text x="210" y="150" text-anchor="middle" class="pb-svg-title-accent">Stream (NNpsk0)</text>
  <text x="210" y="168" text-anchor="middle" class="pb-svg-sub">FILE_CHUNK / PACK_BLOCK</text>

  <path d="M 305 155 L 343 155" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="345" y="126" width="188" height="58" rx="10" class="pb-svg-node" />
  <text x="439" y="150" text-anchor="middle" class="pb-svg-title">Verify</text>
  <text x="439" y="168" text-anchor="middle" class="pb-svg-sub">0x14 + BLAKE3 + fsync</text>

  <path d="M 533 155 L 571 155" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <rect x="573" y="126" width="171" height="58" rx="10" class="pb-svg-node" />
  <text x="658" y="150" text-anchor="middle" class="pb-svg-title">Finish</text>
  <text x="658" y="168" text-anchor="middle" class="pb-svg-sub">0x30 + Journal Clean</text>

  <!-- Row 3: Paused & Reconnecting recovery branches -->
  <rect x="70" y="236" width="195" height="56" rx="10" class="pb-svg-node" />
  <text x="167" y="260" text-anchor="middle" class="pb-svg-title">Paused</text>
  <text x="167" y="277" text-anchor="middle" class="pb-svg-sub">User / Thermal Pause</text>

  <rect x="315" y="236" width="240" height="56" rx="10" class="pb-svg-node" />
  <text x="435" y="260" text-anchor="middle" class="pb-svg-title">Reconnecting (120s)</text>
  <text x="435" y="277" text-anchor="middle" class="pb-svg-sub">RejoinControl + PBJ1 Resume</text>

  <path d="M 167 184 L 167 234" class="pb-svg-edge-dashed" marker-end="url(#pb-arrow-state)" />
  <path d="M 192 236 L 192 186" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />

  <path d="M 255 184 L 365 234" class="pb-svg-edge-dashed" marker-end="url(#pb-arrow-state)" />
  <path d="M 385 236 L 278 186" class="pb-svg-edge" marker-end="url(#pb-arrow-state)" />
</svg>`;

export function renderMermaidDiagram(source: string): string {
  const normalized = source.trim();
  if (normalized.includes('pb-proto') && normalized.includes('pb-ffi')) {
    return wrapDiagram('Rust workspace 9-crate dependency graph (core/).', CRATE_GRAPH_SVG);
  }
  if (normalized.includes('Layer 4') && normalized.includes('Layer 0')) {
    return wrapDiagram('PeerBolt v1 five-layer wire protocol stack.', PROTOCOL_LAYERS_SVG);
  }
  if (normalized.includes('stateDiagram-v2') && normalized.includes('Reconnecting')) {
    return wrapDiagram(
      'Session lifecycle state machine including thermal pause and 120-second NNpsk0 resume.',
      SESSION_STATE_SVG
    );
  }
  throw new Error(
    `[diagrams] Unrecognized mermaid diagram block; add a CSP-safe static SVG mapping in src/lib/diagrams.ts:\n${normalized.slice(0, 120)}`
  );
}
