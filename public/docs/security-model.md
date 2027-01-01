# PeerBolt Security Architecture & Threat Model

This document details PeerBolt's threat model, cryptographic guarantees, rate-limiting and storage defenses, trust state machine, update-manifest verification, and explicit residual risks. For vulnerability reporting instructions, see [`SECURITY.md`](../SECURITY.md).

---

## 1. Assets Protected

1. **File, Folder & Clipboard Confidentiality and Integrity:** All payload bytes and metadata (including filenames, directory trees, and clipboard text/images) transferred across untrusted or hostile LANs (public Wi-Fi, shared campus/office networks).
2. **Long-Term Device Identity Keys (`identity.key.wrapped`):** X25519 static private keys authenticating peers across sessions.
3. **Local Filesystem Integrity:** Protection against directory traversal, symlink escapes, overwriting files outside the user-chosen receive folder, and silent execution of untrusted binaries.
4. **Device Availability (Memory, Disk & CPU):** Resistance to unauthenticated connection floods, oversized frames, decompression bombs, and billion-entry manifest OOM attacks.
5. **Update Supply Chain:** Protection against compromised CDNs, rogue mirrors, or DNS hijacking when checking for newer releases.

---

## 2. Adversary Model & Mitigations

| Threat | Adversary Capability | Mitigation in PeerBolt | Enforcing Crate / Module |
| :--- | :--- | :--- | :--- |
| **Passive LAN Eavesdropping** | Sniffs Wi-Fi/Ethernet traffic on shared network | Mandatory `Noise_XX` / `Noise_NNpsk0` E2E encryption (`X25519` + `AES-256-GCM` or `ChaCha20-Poly1305`) before any `OFFER`, filename, or payload byte is sent. | `pb-crypto::noise` |
| **Active LAN MitM on First Contact** | Intercepts & rewrites TCP packets during initial pairing | Both 64-byte `Hello` packets are bound into the Noise prologue; **commit-before-reveal SAS** binds dialer's static key + 16-byte nonce in `Hello.sas_commit` before responder reveals its nonce (preventing nonce grinding); QR pairing pins responder's static key out of band. | `pb-proto::hello`, `pb-crypto::sas`, `pb-crypto::qr` |
| **Metadata Leak on Declined Transfer** | Unwanted peer sends an offer hoping to push or probe | `OFFER` carries only high-level summary counts; `MANIFEST_PAGE` (filenames/paths) is never exchanged until the receiver explicitly accepts via `OFFER_REPLY`. | `pb-core::session` |
| **Silent Trust Escalation / Rogue Auto-Accept** | Previously accepted one-off peer attempts silent background drop | One-off acceptance never promotes a peer to `Trusted`. Only explicit SAS/QR pairing promotes trust, and `Trusted` peers remain bound by per-device `AutoAcceptPolicy` (default **2 GiB** cap + `NORMATIVE_DENIED_EXTENSIONS`). | `pb-crypto::trust`, `pb-core::engine` |
| **Path Traversal & Symlink Escape** | Malicious sender sends `../../.bashrc`, absolute paths, NULs, or Windows device names | Strict UTF-8 wire path validation (`<= 4,096 B`, component `<= 255 B`, depth `<= 128`, zero `..`/drive letters/control chars) paired with capability-scoped directory handles (`cap-std`), target preservation until finalize, and atomic `.pbpart` renames. | `pb-proto`, `pb-storage::sanitize`, `pb-storage::scoped` |
| **Decompression Bomb** | Sends tiny Zstd frame expanding to gigabytes or allocating 128 MiB decoder window | Decoder caps Zstd window to `MAX_ZSTD_WINDOW_LOG = 22` (4 MiB) and strictly bounds decompressed output against `MAX_FRAME_PAYLOAD` (4 MiB), aborting with `E_LIMIT`. | `pb-transfer::compress` |
| **Connection Flood / Slowloris / OOM** | Floods TCP `41330-41349` with stalled handshakes or giant manifests | Pre-auth timeouts (`HELLO_TIMEOUT = 5 s`, `WHOLE_HANDSHAKE_TIMEOUT = 10 s`), global/per-IP connection & rate limiters, pre-allocation header length caps, and `DeviceMemoryTier` caps (Mobile: 64 MiB buffer / 1M entries; Desktop: 256 MiB / 10M entries). | `pb-core::limiter`, `pb-core::session`, `pb-transfer::scheduler` |
| **Plaintext Key Exposure on Disk** | Local attacker or backup reads app data directory | `identity.key.wrapped` (`PBI1`) is encrypted via **Android Keystore** (excluded from Android Auto Backup / device transfers via `data_extraction_rules.xml` and `full_backup_content.xml`), **Windows DPAPI**, **macOS Keychain**, or **Linux Secret Service (`libsecret`)**. Release builds **fail closed** if OS keywrap is unavailable and require an explicit confirmed **Reset Device Identity** action to recover from keystore loss. | `pb-core::engine`, OS native bridges |
| **Compromised Update CDN / DNS** | Serves tampered `updates.json` pointing to malware | Production builds embed an offline-generated 64-char hex Ed25519 public key (`UPDATES_MANIFEST_PUBKEY_HEX`) and verify the `peerbolt-updates-manifest-v1\n` domain-separated signature inside `pb-ffi` (`ring::signature::ED25519`), over HTTPS with automatic redirects disabled (`followRedirects = false`), bounded 2-hop public-HTTPS anti-SSRF redirect validation, and response size caps. | `pb-crypto::manifest_sig`, `pb-ffi`, `app/lib/core/brand_config.dart` |
| **Dependency Supply Chain** | Vulnerable or license-incompatible Rust crate | Strict `core/deny.toml` policy audited via `cargo-deny` alongside minimal dependency hygiene and 8 `cargo-fuzz` targets (`core/fuzz/` and `fuzz/`). | `core/deny.toml`, `core/fuzz/`, `fuzz/` |

---

## 3. Connection & Session Rate Limiters (`pb-core/src/limiter.rs`)

| Parameter | Limit | Scope |
| :--- | :--- | :--- |
| `MAX_CONCURRENT_UNAUTH_GLOBAL` | `16` | Maximum simultaneous unauthenticated handshakes across all peers |
| `MAX_CONCURRENT_UNAUTH_PER_SOURCE` | `2` | Maximum simultaneous unauthenticated handshakes from one source IP |
| `MAX_RATE_GLOBAL_PER_SEC` | `20 / s` | Maximum new incoming connection attempts globally per second |
| `MAX_RATE_PER_SOURCE_PER_SEC` | `3 / s` | Maximum new incoming connection attempts per source IP per second |
| `MAX_ACTIVE_INCOMING_SESSIONS` | `1` | Active incoming transfer sessions (additional senders receive `E_BUSY`) |
| `MAX_PENDING_OFFERS` | `4` | Maximum queued incoming offers awaiting user decision |
| `HELLO_TIMEOUT` | `5 s` | Hard deadline to complete 64-byte `Hello` exchange |
| `WHOLE_HANDSHAKE_TIMEOUT` | `10 s` | Hard deadline to complete full Noise handshake |

---

## 4. Trust State Machine & Auto-Accept Guardrails (`pb-crypto/src/trust.rs`)

Peers are classified into four ordered trust levels stored in `trust.bin` (`PBT1` v1):

1. **`Unknown (0)`:** First-contact peer. Always requires explicit user acceptance (and SAS/QR verification on first contact).
2. **`Verified (1)`:** Cryptographic identity confirmed via SAS or QR, but not granted auto-accept privileges.
3. **`Trusted (2)`:** Explicitly promoted by the user. Eligible for granular `AutoAcceptPolicy`:
   * `auto_accept_files` (default `true` once promoted to `Trusted`)
   * `max_session_bytes` (default **2 GiB** — `DEFAULT_AUTO_ACCEPT_CAP`, user-configurable)
   * `auto_accept_clipboard` (default `false`)
   * `auto_copy_clipboard` (default `false`)
   * **`NORMATIVE_DENIED_EXTENSIONS`** (disqualifies auto-accept and forces manual confirmation):
     `exe`, `msi`, `bat`, `cmd`, `ps1`, `vbs`, `js`, `jar`, `apk`, `app`, `dmg`, `pkg`, `sh`, `lnk`, `scr`
4. **`Blocked (3)`:** All incoming offers and connections are rejected automatically.

If a previously paired peer presents a different static X25519 key, PeerBolt raises a **key-changed warning** and refuses silent trust inheritance until re-verified.

---

## 5. Signed Release Manifest Verification (`updates.json`)

Production builds verify release manifests offline-signed via `peerbolt manifest sign` (see [`docs/CLI.md`](CLI.md)):
* **Algorithm:** Ed25519 (`ring::signature::ED25519`) over `b"peerbolt-updates-manifest-v1\n" || payload_utf8`.
* **Key Isolation:** The 32-byte signing seed is kept strictly offline; only the 64-char hex public key is compiled into releases via `--dart-define=UPDATES_MANIFEST_PUBKEY_HEX=<pubkey>`.
* **Transport Hardening:** HTTPS only, automatic redirects disabled (`followRedirects = false`) with bounded 2-hop public-HTTPS anti-SSRF redirect validation, bounded response body, ETag/304 conditional caching, 12-hour cooldown, and Google Play channel isolation (`DISTRIBUTION_CHANNEL=play` never prompts external APK installs).

* **Key Lifecycle, Rotation & Recovery:**
  * **One Long-Lived Key Across Releases:** A single offline Ed25519 keypair signs `updates.json` across versions so older installed binaries can cryptographically verify future update manifests.
  * **Planned Rotation:** Rotate keys cleanly via an overlap window—ship a release trusting the new public key before retiring the previous signing seed, and remove the old key in a subsequent release.
  * **Lost Signing Seed:** Core LAN transfers remain 100% unaffected. Only automatic in-app update notifications stop accepting newly signed manifests until users manually install a release embedding the replacement public key from GitHub Releases or `peerbolt.premansh.in/downloads`.
  * **Compromised Signing Seed:** Key exposure alone cannot push forged updates unless an attacker also compromises web hosting or DNS to serve a malicious `updates.json`; immediate mitigation is revoking the compromised public key in a new release while maintaining MFA/DNSSEC/CAA protections on the web origin.
---

## 6. Explicit Residual Risks

No LAN tool can eliminate every physical or OS-level threat. Users should be aware of the following boundaries:

* **Compromised Endpoint OS:** PeerBolt protects data in transit and wraps identity keys via the OS keychain/keystore, but cannot protect files or clipboard items from root/SYSTEM malware already running on the sending or receiving device.
* **User Bypassing SAS Verification:** Ignoring or blindly confirming the 6-digit / 4-word SAS on an untrusted public network weakens first-contact MitM protection (use QR pairing when devices are physically next to each other).
* **Local Traffic Analysis:** UDP beacons (`PBB1`) and mDNS announcements reveal that a PeerBolt device is present on the LAN unless visibility is set to **Hidden** (and **Contacts Only** omits the device display name and uses rotating epoch tokens). TCP packet timing and total transfer volume remain observable to a local router or Wi-Fi sniffer.
* **Unverified Builds:** Running third-party binaries without checking published `SHA256SUMS.txt` or compiling from source bypasses supply-chain guarantees.
