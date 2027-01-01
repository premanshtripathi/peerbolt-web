# PeerBolt Wire Protocol v1 Specification (Frozen)

This document is the human-readable normative reference for PeerBolt Wire Protocol **v1** (`PROTO_VERSION = 1`). The machine-readable companion schema lives in [`docs/protocol.json`](protocol.json) and is verified continuously against `core/crates/pb-proto` by `cargo test -p pb-proto --test protocol_json_sync`.

All multi-byte integer fields on the wire are encoded in **big-endian** (network byte order) unless stated otherwise. Structured control payloads use canonical **CBOR** (`ciborium`).

---

## 1. Ports, Transport & Architectural Layering

| Channel | Protocol / Port | Purpose |
| :--- | :--- | :--- |
| **Control & Data Lanes** | TCP `41330-41349` (`DEFAULT_TCP_PORT` `41330` with fallback range) | Pre-handshake `Hello`, Noise handshake, encrypted framing, parallel data streams |
| **UDP Discovery Beacon** | UDP `41318` (`BEACON_UDP_PORT`) | Fixed 128-byte unauthenticated LAN presence hint (`PBB1`) |
| **mDNS Service Discovery** | UDP `5353` (`MDNS_UDP_PORT`) | `_peerbolt._tcp.local.` zero-config peer discovery |

```mermaid
flowchart TB
    L4["Layer 4: Session & Transfer State Machine (OFFER, MANIFEST, VERIFY, SESSION_END)"]
    L3["Layer 3: 20-Byte Encrypted Frame Header + CBOR / Raw Payload (<= 4 MiB)"]
    L2["Layer 2: Noise Transport Record Layer (<= 65,535 B ciphertext / 65,519 B plaintext + 16 B AEAD tag)"]
    L1["Layer 1: 64-Byte Pre-Handshake Hello (PBH1) + Noise_XX / Noise_NNpsk0 Handshake"]
    L0["Layer 0: TCP (Port 41330) + Candidate Path Racing (50 ms staggered)"]
    L4 --> L3 --> L2 --> L1 --> L0
```

Zero filenames, clipboard payloads, or file bytes are ever transmitted prior to completing Layer 1 transport key establishment.

---

## 2. Normative Protocol Limits (`pb-proto::limits`)

Every limit below is enforced prior to memory allocation or disk I/O to prevent DoS and resource-exhaustion attacks.

| Constant | Value | Enforcement Scope |
| :--- | :--- | :--- |
| `PROTO_VERSION` | `1` | Wire protocol major version |
| `HELLO_LEN` | `64` bytes | Fixed pre-handshake `PBH1` packet length |
| `MAX_BEACON_LEN` | `128` bytes | Fixed UDP `PBB1` discovery beacon length |
| `MAX_BEACON_NAME_LEN` | `48` bytes | Maximum UTF-8 display name length inside a UDP beacon |
| `MAX_HANDSHAKE_MSG_LEN` | `2,048` bytes | Maximum Noise handshake message size (`pb-crypto`) |
| `MAX_RECORD_CIPHERTEXT` | `65,535` bytes | Maximum Noise transport record ciphertext length |
| `AEAD_TAG_LEN` | `16` bytes | AEAD authentication tag length |
| `MAX_RECORD_PLAINTEXT` | `65,519` bytes | Maximum Noise transport record plaintext length |
| `FRAME_HEADER_LEN` | `20` bytes | Fixed encrypted frame header length |
| `MAX_FRAME_PAYLOAD` | `4,194,304` bytes (4 MiB) | Hard upper bound on any single frame payload |
| `SEGMENT_LEN` | `8,388,608` bytes (8 MiB) | Segment granularity for large files (`>= 1 MiB`) |
| `PACK_THRESHOLD_LEN` | `1,048,576` bytes (1 MiB) | Files strictly smaller than 1 MiB use the small-file pack lane |
| `PACK_TARGET_LEN` | `8,388,608` bytes (8 MiB) | Target aggregated pack block size |
| `PACK_HARD_CAP_LEN` | `12,582,912` bytes (12 MiB) | Hard upper ceiling for a single pack |
| `MAX_PACK_MEMBERS` | `4,096` entries | Maximum files per pack |
| `MAX_MANIFEST_PAGE_ENTRIES` | `4,096` entries | Maximum manifest entries per `MANIFEST_PAGE` |
| `MAX_CONTROL_PAYLOAD` | `1,048,576` bytes (1 MiB) | Maximum decoded CBOR control payload size |
| `MAX_PATH_BYTES` | `4,096` bytes | Maximum normalized UTF-8 wire path length |
| `MAX_COMPONENT_BYTES` | `255` bytes | Maximum single path component length |
| `MAX_PATH_DEPTH` | `128` levels | Maximum nested directory depth |
| `MAX_DATA_CONNECTIONS` | `16` streams | Protocol wire ceiling on parallel data connections |
| `MAX_MANIFEST_AHEAD_PAGES` | `4` pages | Maximum manifest pages sent ahead of data |
| `MAX_MANIFEST_WINDOW_PAGES` | `8` pages | Sliding window of unacknowledged manifest pages |
| `RECONNECT_WINDOW_SECS` | `120` seconds | Session rejoin window after transient link loss |

---

## 3. Layer 1 — Pre-Handshake (`Hello`) & Noise Handshake

### 3.1 Fixed 64-Byte `Hello` Packet (`PBH1`)

Immediately upon TCP connect, both peers exchange a fixed **64-byte** `Hello` packet (dialer first; enforced by `HELLO_TIMEOUT = 5 s` and `WHOLE_HANDSHAKE_TIMEOUT = 10 s`). Both raw 64-byte `Hello` packets are bound into the Noise prologue to prevent downgrade tampering.

| Byte Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0..4` | 4 B | `magic` | ASCII `PBH1` (`0x50 0x42 0x48 0x31`) |
| `4..6` | 2 B | `proto_min` | Minimum supported protocol version (`u16`, inclusive; MUST satisfy `proto_min <= proto_max`) |
| `6..8` | 2 B | `proto_max` | Maximum supported protocol version (`u16`, inclusive) |
| `8` | 1 B | `role` | `TransportRole`: `0` = `Dialer` (Noise initiator), `1` = `Listener` (Noise responder) |
| `9` | 1 B | `cipher_caps` | Bitmask: bit 0 (`0x01`) = `CIPHER_AES_GCM_HW`, bit 1 (`0x02`) = `CIPHER_CHACHA20_POLY1305` |
| `10..12` | 2 B | `feature_bits` | Capability bitmask (see table below) |
| `12` | 1 B | `intent` | `HelloIntent`: `0` = `Normal`, `1` = `QrPair`, `2` = `JoinData`, `3` = `RejoinControl` |
| `13..16` | 3 B | `reserved` | MUST be `[0x00, 0x00, 0x00]`; any non-zero byte fails decoding (`ReservedNonZero`) |
| `16..48` | 32 B | `sas_commit` | Dialer SAS commitment on first contact; MUST be all-zero for `Listener` |
| `48..64` | 16 B | `hint` | Intent `1` (`QrPair`): QR nonce hash prefix; Intents `2`/`3`: `session_id`; otherwise all-zero |

**`feature_bits` (`u16`) Registry:**

| Bit | Constant | Purpose |
| :--- | :--- | :--- |
| `1 << 0` | `FEATURE_ZSTD` | Adaptive Zstandard compression supported |
| `1 << 1` | `FEATURE_MULTIPATH` | Parallel multipath data connections supported |
| `1 << 2` | `FEATURE_AWARE_BRIDGE` | Wi-Fi Aware bridge supported |
| `1 << 3` | `FEATURE_PROBE_ONLY` | Lightweight peer reachability probe (Msg1/Msg2 only, no transfer) |
| `1 << 4` | `FEATURE_PAIR_ONLY` | Zero-file mutual SAS pairing session (promotes both peers to `Trusted`) |
| `1 << 5` | `FEATURE_LINK_TEST` | Memory-only authenticated link speed test via `0xE1`/`0xE2` extension frames |

### 3.2 Cipher Negotiation & Noise Patterns

* **Cipher Suites:**
  * `Aes256Gcm` -> `Noise_XX_25519_AESGCM_BLAKE2s` (selected when both peers advertise hardware AES-GCM via `CIPHER_AES_GCM_HW`).
  * `ChaCha20Poly1305` -> `Noise_XX_25519_ChaChaPoly_BLAKE2s` (fallback/ARM-friendly constant-time suite).
* **Primary Control Connection (`Normal` / `QrPair`):** Mutual authentication via `Noise_XX` (3 handshake messages, `<= 2,048` bytes each). Handshake encrypted payloads carry CBOR peer metadata and 16-byte random SAS nonces.
* **Secondary Data & Rejoin Connections (`JoinData` / `RejoinControl`):** Fast 1-RTT authentication via `Noise_NNpsk0` using a per-session PSK derived from the control connection's Noise handshake hash `h`.

### 3.3 Domain-Separated BLAKE3 KDF Contexts & Commit-Before-Reveal SAS

All secondary keys and authentication strings are derived via `blake3::derive_key` with fixed domain-separation context strings (`pb-crypto/src/kdf.rs`):

| Constant | Exact Context String / Domain | Purpose |
| :--- | :--- | :--- |
| `CTX_DATA_CONN_PSK` | `"Peerbolt 2026-10-20 data-conn-psk"` | Derives per-session PSK for `JoinData` / `RejoinControl` `Noise_NNpsk0` streams |
| `CTX_SAS` | `"Peerbolt 2026-10-20 sas"` | Derives 6-digit numeric PIN and 4-word BIP-39 SAS from Noise hash `h` + both 16-byte nonces |
| `CTX_SAS_COMMIT` | `"Peerbolt 2026-10-20 sas-commit"` | Dialer commits to its static public key + 16-byte initiator nonce inside `Hello.sas_commit` before seeing responder's nonce |
| `CTX_PAIR` | `"Peerbolt 2026-10-20 pair"` | Derives pairing confirmation material from `h` |
| `CTX_SAFETY` | `"Peerbolt 2026-10-20 safety"` | Derives canonical safety/fingerprint code from sorted static public keys |
| `TRUSTED_DISCOVERY_DOMAIN` | `b"peerbolt-trust-v1"` | Rotating 16-byte discovery token: `trunc16(BLAKE3("peerbolt-trust-v1" || static_pub || epoch_be))` |

**Why Commit-Before-Reveal SAS Matters:** Because the dialer commits `BLAKE3_KDF(CTX_SAS_COMMIT, static_pub || initiator_nonce)` inside `Hello` before receiving the responder's nonce in Message 2, an active MitM cannot grind nonces to force a matching 6-digit PIN or 4-word BIP-39 code. The listener verifies the commitment upon receiving Message 3 and immediately aborts with `E_AUTH` on mismatch.

---

## 4. Layer 2 & Layer 3 — Record Layer & 20-Byte Frame Header

### 4.1 Noise Transport Record Layer

Encrypted transport frames are segmented across length-prefixed Noise transport records capped at **65,535 bytes** ciphertext (**65,519 bytes** plaintext + **16-byte** AEAD tag). Any record exceeding `MAX_RECORD_CIPHERTEXT` or failing AEAD authentication immediately terminates the connection.

### 4.2 20-Byte Big-Endian Frame Header

Every Layer 3 message begins with a fixed 20-byte header (`pb-proto/src/frame.rs`):

| Byte Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0` | 1 B | `type` | `FrameType` wire byte code (see Section 4.3) |
| `1` | 1 B | `flags` | `FrameFlags` bitmask: bit 0 (`0x01`) = `ZSTD`, bit 1 (`0x02`) = `LAST`, bit 2 (`0x04`) = `NEEDS_ACK`. Unknown bits rejected. |
| `2..4` | 2 B | `reserved` | MUST be `0x0000`; any non-zero value returns `ReservedNonZero` |
| `4..8` | 4 B | `unit_id` | `u32` (`file_id`, `pack_id`, page number, or `0`) |
| `8..16` | 8 B | `offset` | `u64` (byte offset within file/pack, sequence number, nonce, or total count) |
| `16..20` | 4 B | `len` | `u32` payload length in bytes (`<= 4,194,304` / 4 MiB) |

### 4.3 Normative Frame Registry

| Code | Name | Direction | `unit_id` | `offset` | Payload |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `0x01` | `OFFER` | S -> R | `0` | `0` | CBOR Offer (summary totals, sender capabilities, transfer kind) |
| `0x02` | `OFFER_REPLY` | R -> S | `0` | `0` | CBOR OfferReply (accept/decline, collision policy, `OfferLimits`) |
| `0x03` | `MANIFEST_PAGE` | S -> R | Page number | First entry ID | CBOR entries & pack descriptors (optional `ZSTD`) |
| `0x04` | `MANIFEST_ACK` | R -> S | Page number | `0` | CBOR per-entry dispositions (transfer / skip / resume offsets) |
| `0x05` | `MANIFEST_END` | S -> R | Total pages | Total entries | CBOR final manifest totals |
| `0x10` | `FILE_CHUNK` | S -> R | `file_id` | Byte offset in file | Raw bytes for segmented files (`>= 1 MiB`; optional `ZSTD`) |
| `0x11` | `PACK_BLOCK` | S -> R | `pack_id` | Byte offset in pack | Raw bytes for small-file packs (`< 1 MiB`; optional `ZSTD`) |
| `0x12` | `SEGMENT_END` | S -> R | `file_id` | Segment start offset | 32-byte BLAKE3 segment chaining value (CV) |
| `0x13` | `PACK_END` | S -> R | `pack_id` | Pack length | 32-byte BLAKE3 pack hash |
| `0x14` | `FILE_END` | S -> R | `file_id` | File size | 32-byte BLAKE3 root hash |
| `0x15` | `UNIT_COMMIT` | R -> S | `0` | Commit sequence | CBOR list of durable committed segments/packs/files |
| `0x16` | `SEGMENT_NACK` | R -> S | `file_id` | Segment start offset | 1-byte failure reason (triggers segment retry) |
| `0x17` | `FILE_VERIFIED` | R -> S | `file_id` | `0` | 1-byte status (`OK`, `HASH_MISMATCH`, `IO_ERROR`, `REJECTED`, `EXISTS`) |
| `0x20` | `CONTROL` | Both | `0` | Sequence | CBOR `Pause`, `Resume`, `Cancel`, `LinkHint` |
| `0x21` | `PING` | Both | `0` | Nonce | 8-byte timestamp |
| `0x22` | `PONG` | Both | `0` | Nonce | Timestamp echo + receiver telemetry/stats |
| `0x23` | `ERROR` | Both | Unit or `0` | `0` | CBOR `{ code, detail }` |
| `0x30` | `SESSION_END` | Both | `0` | `0` | CBOR terminal summary totals (files, bytes, failures) |
| `0xE0..=0xEF` | `Extension(u8)` | Both | Extension-defined | Extension-defined | Forward-compatible ignorable extension frames (e.g., `0xE1`/`0xE2` memory-only link speed test, up to 64 GiB) |

### 4.4 Golden Worked Vector (Appendix D.3)

A `FILE_CHUNK` header for `file_id = 42`, `offset = 8 MiB` (`8,388,608`), `length = 4 MiB` (`4,194,304`), `flags = 0x00`:

```text
Hex:      10 00 0000 0000002A 0000000000800000 00400000
Compact:  100000000000002A000000000080000000400000
```

Verify locally with `peerbolt inspect 100000000000002A000000000080000000400000` (see [`docs/CLI.md`](CLI.md)).

### 4.5 Wire Error Codes (`WireErrorCode`)

Unrecognized future codes decode into `WireErrorCode::Unknown(u8)` so additive minor-version codes never break deserialization.

| Byte | Identifier | Retryable | Meaning |
| :--- | :--- | :--- | :--- |
| `0x01` | `E_PROTOCOL` | No | Malformed or illegal frame |
| `0x02` | `E_VERSION` | No | No overlapping protocol version |
| `0x03` | `E_AUTH` | No | Noise handshake, QR token, or SAS commitment failure |
| `0x04` | `E_REJECTED` | No | Receiver declined transfer offer |
| `0x05` | `E_BUSY` | **Yes** | Peer is currently busy in another active session |
| `0x06` | `E_NO_SPACE` | No | Insufficient destination free space |
| `0x07` | `E_PATH_INVALID` | No | Entry violates strict wire path safety rules |
| `0x08` | `E_LIMIT` | No | Protocol limit exceeded (depth, count, entry cap, frame/decompression size) |
| `0x09` | `E_HASH_MISMATCH` | **Yes** | Integrity mismatch (segment CV, pack hash, or file root hash; up to 3 retries) |
| `0x0A` | `E_IO` | No | Local disk or storage I/O error |
| `0x0B` | `E_CANCELLED` | No | Transfer cancelled by user or peer |
| `0x0C` | `E_TIMEOUT` | **Yes** | Liveness failure (keepalive or ping timeout) |
| `0x0D` | `E_SOURCE_CHANGED` | No | Source file size or modification timestamp changed during read |
| `0x0E` | `E_UNSUPPORTED` | No | Target filesystem or feature cannot represent entry |
| `other` | `E_UNKNOWN` | No | Forward-compatible unknown error byte preserved for logging/UI |

---

## 5. Layer 4 — Session Lifecycle & Side States

```mermaid
stateDiagram-v2
    [*] --> Discover: UDP PBB1 / mDNS / QR / IP
    Discover --> Connect: Staggered 50ms path race + PBH1 Hello
    Connect --> Handshake: Noise_XX + SAS/QR + Trust Check
    Handshake --> Offer: 0x01 OFFER / 0x02 OFFER_REPLY
    Offer --> Manifest: 0x03 MANIFEST_PAGE / 0x04 MANIFEST_ACK
    Manifest --> Stream: JoinData (NNpsk0) + FILE_CHUNK / PACK_BLOCK
    Stream --> Verify: 0x14 FILE_END + BLAKE3 fold + fsync + rename
    Verify --> Finish: 0x30 SESSION_END + Journal Cleanup
    Finish --> [*]
    Stream --> Paused: User / Thermal Pause
    Paused --> Stream: Control Resume
    Stream --> Reconnecting: Link Loss (120s window)
    Reconnecting --> Stream: RejoinControl (NNpsk0) + Journal Resume
```

1. **Discover:** mDNS (`_peerbolt._tcp.local.`), UDP `PBB1` beacons, cached trusted addresses, QR URI, or typed `IP:PORT`.
2. **Connect:** Staggered connection race (50 ms steps) across ranked candidate addresses; first path to complete the 64-byte `Hello` wins.
3. **Handshake:** `Noise_XX` + commit-before-reveal SAS (or single-use QR pairing) + trust store lookup & key-change detection.
4. **Offer:** `OFFER` / `OFFER_REPLY` negotiated **before** any manifest pages are sent—declining an offer never leaks filenames or directory structure.
5. **Manifest:** Paged `MANIFEST_PAGE` / `MANIFEST_ACK` (window of 8 pages, up to 4 ahead; max 4,096 entries or 1 MiB per page). Every path is validated before disk I/O.
6. **Stream:** Parallel `JoinData` (`Noise_NNpsk0`) workers pull atomic units from a shared queue (`FILE_CHUNK` for files `>= 1 MiB` in 8 MiB segments; `PACK_BLOCK` for small files `< 1 MiB`—zero `.tar` overhead). `SEGMENT_END` carries 32-byte BLAKE3 chaining values; receiver replies with `UNIT_COMMIT` once durable.
7. **Verify:** On `FILE_END`, receiver folds verified 8 MiB segment chaining values into the BLAKE3 root hash (holding back the final segment for streaming root folding), `fsync`s, atomically renames the `.pbpart` file, and sends `FILE_VERIFIED`.
8. **Finish:** `SESSION_END` exchanges final totals and cleans up the sidecar journal.

**Side States:**
* **Paused:** Triggered by user pause or thermal throttling; scheduler halts new unit dispatch while allowing in-flight units to settle cleanly.
* **Reconnecting:** On link drop, PeerBolt enters a **120-second** reconnect window—rediscovering by Peer ID, racing candidate paths, rejoining via `RejoinControl` (`Noise_NNpsk0`), and resuming from the durable `PBJ1` journal without re-prompting the user.

---

## 6. Auxiliary Wire & On-Disk Formats

### 6.1 UDP Discovery Beacon (`PBB1`, Fixed 128 Bytes, UDP `41318`)

| Byte Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0..4` | 4 B | `magic` | ASCII `PBB1` (`0x50 0x42 0x42 0x31`) |
| `4` | 1 B | `version` | Beacon schema version (`1`) |
| `5` | 1 B | `flags` | Bit 0 (`0x01`) = `LISTENING`, bit 1 (`0x02`) = `BUSY`, bit 2 (`0x04`) = `CONTACTS_ONLY` |
| `6..8` | 2 B | `tcp_port` | Listener TCP port (`u16`) |
| `8..24` | 16 B | `token` | Rotating ephemeral discovery token (derived per 10-minute epoch for trusted peers) |
| `24..32` | 8 B | `epoch` | Discovery epoch counter (`u64`, 10-minute intervals) |
| `32` | 1 B | `name_len` | Display name byte length (`<= 48`; MUST be `0` when `CONTACTS_ONLY` flag is set) |
| `33..33+name_len` | `0..48` B | `display_name` | UTF-8 device display name (omitted in `CONTACTS_ONLY` mode) |
| `33+name_len..128` | Pad | `padding` | Zero-padded to exact 128 bytes |

### 6.2 QR Pairing URI (`peerbolt://j?...`)

Generated by `pb-crypto::qr` for single-use out-of-band pairing and direct connection bootstrapping:

```text
peerbolt://j?v=<ver>&ssid=<ssid>&psk=<wifi_psk>&sec=<sec>&ip=<ip>&p=<port>&k=<static_pubkey>&n=<nonce>&exp=<unix_exp>
```

* `k` binds the responder's static X25519 public key directly (eliminating manual SAS comparison).
* `n` is a single-use pairing nonce whose hash prefix is placed in `Hello.hint` with `HelloIntent::QrPair`.
* `exp` enforces a strict short-lived expiration timestamp.

### 6.3 Sidecar Resume Journal (`.peerbolt.journal`, `PBJ1`)

Append-only binary log written by `pb-storage::journal` for crash-safe resumption across app restarts or link drops:

* **8-Byte Versioned Header (`PBJ1`):** `magic[4]` (`"PBJ1"`) `||` `version[2]` (`u16 = 1`) `||` `reserved[2]` (`[0, 0]`). (Reader retains backward compatibility for legacy headerless v0 journals.)
* **Fixed 57-Byte Records:**

| Byte Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0` | 1 B | `record_type` | `1` = `SegDone`, `2` = `FileDone`, `3` = `PackDone`, `4` = `FileAbort` |
| `1..17` | 16 B | `key` | Persistent content key: `trunc16(BLAKE3(sender_peer_id || normalized_wire_path || size || mtime_ns))` |
| `17..21` | 4 B | `seg_index` | 0-indexed segment number (`u32`, `0` for file/pack records) |
| `21..53` | 32 B | `hash` | 32-byte BLAKE3 chaining value (`SegDone`), file root (`FileDone`), or pack hash (`PackDone`) |
| `53..57` | 4 B | `crc32c` | Hardware-accelerated CRC32C checksum (`u32`) over bytes `0..53` |

Partially written trailing records from sudden power loss fail CRC32C and are cleanly truncated on replay without invalidating earlier durable segments.

---

## 7. Strict Wire Path Safety Rules

Every path received in `MANIFEST_PAGE` is validated before touching the OS filesystem (`pb-proto` + `pb-storage::sanitize`):

* Valid UTF-8, forward-slash (`/`) separated relative paths only; leading `/` or Windows drive letters (`C:`) are rejected with `E_PATH_INVALID`.
* Zero `.` or `..` traversal components, zero NUL bytes, and zero ASCII control characters.
* Hard bounds: total path `<= 4,096` bytes, each component `<= 255` bytes, nesting depth `<= 128`.
* Cross-platform filename hygiene: Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`), trailing dots/spaces, and forbidden characters are neutralized or rejected cleanly; symlinks and directory escapes outside the destination root are blocked via capability-scoped directory handles (`cap-std`).
