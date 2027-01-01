# PeerBolt System Architecture

PeerBolt uses a strict **engine/UI split**: all protocol parsing, cryptography, networking, storage, and transfer scheduling live in a single pure-Rust workspace (`core/`), exposed through a narrow C ABI (`pb-ffi`) to a cross-platform Flutter application (`app/`) backed by minimal OS-native bridges.

---

## 1. Crate Dependency Graph (`core/crates/`)

```mermaid
flowchart BT
    proto[pb-proto]
    crypto[pb-crypto]
    net[pb-net]
    storage[pb-storage]
    transfer[pb-transfer]
    core[pb-core]
    ffi[pb-ffi]
    cli[pb-cli]
    testkit[pb-testkit]

    crypto --> proto
    net --> proto
    net --> crypto
    storage --> proto
    storage --> crypto
    transfer --> proto
    transfer --> crypto
    transfer --> storage
    core --> proto
    core --> crypto
    core --> storage
    core --> net
    core --> transfer
    ffi --> core
    cli --> core
    testkit --> core
```

| Crate | Core Responsibilities |
| :--- | :--- |
| `pb-proto` | Wire constants (`limits.rs`), 64-byte `Hello`, 128-byte `Beacon`, 20-byte `FrameHeader`, CBOR control payloads, `WireErrorCode`, and canonical wire path rules. Zero internal dependencies. |
| `pb-crypto` | `X25519` static identities, `Noise_XX` / `Noise_NNpsk0` state machines (`snow`), commit-before-reveal SAS (6-digit + BIP-39 4-word), BLAKE3 streaming & subtree CV folding, `PBT1` trust store, QR URI codec, and Ed25519 `updates.json` signature verification (`ring`). |
| `pb-net` | OS network interface discovery, link-class ranking (`LinkClass`), per-interface bound UDP `PBB1` beacon broadcast/listen with interface-change grace reconciliation, mDNS (`mdns-sd`), and staggered 50 ms Happy-Eyeballs connection racing. |
| `pb-storage` | Capability-scoped receive directories (`cap-std`), cross-OS preallocation, Windows VDL sequential reorder buffer (`write_at_tracked`), positional zero-copy I/O, Android SAF (`content://`) & `mediastore://` FD sinks preserving existing targets until finalize, atomic `.pbpart` rename commits with Windows lock retries, `PBJ1` append-only resume journals, and OS-aware filename sanitization. |
| `pb-transfer` | Dual-lane transfer pipeline (`FILE_CHUNK` segmented lane + `PACK_BLOCK` small-file lane), `.pbpart`/skip-aware storage preflight, `DeviceMemoryTier` backpressure budgets, adaptive parallelism controller, stream-drop `FileEnd`/`SegmentEnd` rescue, fatal storage error propagation, and bounded Zstd compression. |
| `pb-core` | Session orchestration, incoming visibility enforcement (`Everyone`, `ContactsOnly`, `Hidden`), unauthenticated/session rate limiters, 15-minute ephemeral clipboard sweeper, `PBI1` identity management, and sanitized rolling diagnostics (`peerbolt.log`). |
| `pb-ffi` | C ABI (`libpeerbolt_ffi`) bridging Rust async runtime to Dart FFI, Android `android_setsocknetwork` binding, and Ed25519 verification entry points. |
| `pb-cli` | Headless `peerbolt` binary (`send`, `recv`, `discover`, `inspect`, `bench`, `manifest`). |
| `pb-testkit` | End-to-end multi-peer harnesses, fault/chaos injection, kill-loop resume recovery tests, and deterministic fuzz smoke tests. |

---

## 2. Transfer Pipeline, Memory Tiers & Adaptive Parallelism

### 2.1 Dual-Lane Scheduling (Zero `.tar` Overhead)

* **Large-File Segmented Lane (`>= 1 MiB`):** Files are split into **8 MiB** (`SEGMENT_LEN`) work units (`WorkUnit::Segment`) pulled concurrently by worker streams from a single shared work queue. Positional I/O (`pread`/`pwrite`) writes verified segments directly to their target offsets so out-of-order arrival across parallel TCP streams requires zero reassembly copies.
* **Small-File Pack Lane (`< 1 MiB`):** Small files are streamed sequentially into **8 MiB** target (**12 MiB** hard cap, max **4,096** members) pack units (`WorkUnit::Pack`), eliminating per-file round-trip latency without creating temporary archive files on disk.

### 2.2 Device Memory Tiers (`pb-transfer::scheduler::DeviceMemoryTier`)

Backpressure and session bounds adapt at compile time to prevent OOM kills on mobile devices even when receiving massive directory trees from trusted peers:

| Tier | Platforms | Max Receiver In-Flight Buffer | Max Data Streams | Max Offer Entries | Default Pending ACKs / Stream |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mobile** | Android, iOS | **64 MiB** | **4** | **1,000,000** | `1` |
| **Desktop** | Linux, Windows, macOS | **256 MiB** | **8** | **10,000,000** | `2` (`1` on 2.4 GHz / 100M) |

### 2.3 Link Ranking & Dynamic Parallelism Controller

Candidate interfaces and active paths are ranked by `LinkClass` (`pb-transfer/src/scheduler.rs`):

| Rank | `LinkClass` | Initial Streams | Max Streams |
| :--- | :--- | :--- | :--- |
| 1 | `ThunderboltOrUsb4` | 4 | 8 |
| 2 | `WiredEthernet2_5GPlus` | 3 | 6 |
| 3 | `WiredEthernet1G` | 2 | 4 |
| 4 | `UsbTether` (USB 3.x RNDIS/NCM) | 2 | 3 |
| 5 | `WifiDirectOrP2p` (Wi-Fi Direct / Aware / AWDL) | 2 | 2 |
| 6 | `Wifi5or6GHz` (5 / 6 GHz infrastructure Wi-Fi) | 2 | 3 |
| 7 | `Wifi2_4GHzOrFastEthernet` (2.4 GHz / 100 Mbps) | 1 | 2 |

Every **2 seconds**, the dynamic parallelism controller evaluates aggregate goodput:
* **Increase (+1 stream):** Added when goodput improves by `>= 8%`, RTT does not inflate by `> 30%`, and CPU utilization stays below `85%`.
* **Decrease (-1 stream + 10 s hold):** Dropped when goodput degrades by `> 10%` to avoid Wi-Fi airtime contention or bufferbloat.

### 2.4 Adaptive Zstd Compression & Bomb Defense (`pb-transfer::compress`)

* **Fast-Path Bypass:** Compression is skipped automatically when payload `< 4,096` bytes (`MIN_COMPRESS_BYTES`), link goodput `>= 300 MB/s` (`SPEED_BYPASS_COMPRESSION_BPS`), or the file extension matches `KNOWN_COMPRESSED_EXTENSIONS` (images/RAW, video/audio, archives, packages/disk images like `.apk`/`.dmg`/`.deb`, and compressed office/ebook containers like `.docx`/`.xlsx`/`.epub`).
* **Decompression-Bomb Cap:** Receiver decoders enforce `MAX_ZSTD_WINDOW_LOG = 22` (`2^22 = 4 MiB`), matching `MAX_FRAME_PAYLOAD` so hostile frames cannot trigger 64–128 MiB window allocations or unbounded expansion.


### 2.5 Pack-Boundary Durability Batching (`pb-storage` + `pb-transfer`)

* **Large-File Segmented Lane:** Uses cross-OS preallocation (with Windows NTFS VDL sequential reorder buffering via `write_at_tracked`, deferring `SegDone` journal entries until segments flush to disk) and 64 MiB group-commit flushing in `DurabilityMode::Safe`, finalizing each completed file with `sync_data()` and an atomic `.pbpart` rename (with Windows transient lock retries and Android target preservation until finalize).
* **Small-File Pack Lane (`PACK_BLOCK`):** On Linux local filesystems (`LocalDirStorageProvider`), `DurabilityMode::Safe` finalizes individual member files inside a pack without per-file `fdatasync`/`fsync(dir)` barriers, then executes **one** pack-boundary `libc::syncfs()` on an `O_RDONLY` root directory descriptor (`sync_pack_boundary()`) immediately before committing `PackDone` to `.peerbolt.journal`. This eliminates ~99.8% of serial ext4 journal flushes on 10,000-file trees while preserving atomic pack crash-resume semantics. `DurabilityMode::Paranoid`, Android `ScopedStorageProvider`, Windows, and macOS retain per-file finalize barriers.

### 2.6 IEC 80000-13 Byte & Speed Unit Alignment

Both `pb-cli` and the Flutter UI (`app/lib/core/speed_units.dart`) enforce consistent **IEC 80000-13** unit semantics across transfer cards, history, partials, clipboard sheets, and trusted auto-accept size limits:
* **Decimal mode (default — `MB/s` / `Mbps`):** Uses SI base-10 divisors (`1000^n`) labeled `KB`, `MB`, `GB`, `TB`.
* **Binary mode (`MiB/s`):** Uses IEC base-2 divisors (`1024^n`) labeled `KiB`, `MiB`, `GiB`, `TiB`.
---

## 3. C FFI Boundary (`pb-ffi`)

`core/crates/pb-ffi/src/c_api.rs` exposes a **41-symbol** JSON-envelope C ABI consumed by Dart's `dart:ffi` (`app/lib/bridge_generated/pb_ffi_bindings.dart`, binding 40 symbols plus native-only `pb_ffi_register_keywrap_callbacks`).

* **Memory Ownership Rule:** Every function returning `*mut c_char` allocates a NUL-terminated UTF-8 JSON string owned by Rust. Dart MUST copy the string and immediately release it by calling `pb_ffi_free_string(ptr)`.
* **Primary C ABI Surface:**
  * **Lifecycle & Memory:** `pb_ffi_engine_init`, `pb_ffi_engine_dispose`, `pb_ffi_engine_local_port`, `pb_ffi_free_string`.
  * **Discovery & Visibility:** `pb_ffi_start_discovery`, `pb_ffi_stop_discovery`, `pb_ffi_set_visibility`, `pb_ffi_scan_interfaces`.
  * **Transfer, Diagnostics & Verification:** `pb_ffi_send_to_peer`, `pb_ffi_send_memory_blob`, `pb_ffi_accept_offer`, `pb_ffi_decline_offer`, `pb_ffi_confirm_sas`, `pb_ffi_cancel_session`, `pb_ffi_probe_peer`, `pb_ffi_pair_peer`, `pb_ffi_speed_test_peer`, `pb_ffi_verify_manifest_ed25519`.
* **Event Delivery:** Rust pushes asynchronous session, peer, progress, and clipboard events to Dart without blocking Tokio worker threads.

---

## 4. Native Platform Bridges (`app/`)

Each platform implements only the OS primitives Rust cannot access portably:

| Platform | Native Source Files | Responsibilities |
| :--- | :--- | :--- |
| **Android (Kotlin)** | `MainActivity.kt`, `TransferPlatformPlugin.kt`, `AndroidStorageBridge.kt`, `TransferService.kt`, `ClipboardTileService.kt`, `ClipboardTileActivity.kt`, `NotificationActionReceiver.kt`, `QrScannerActivity.kt`, `data_extraction_rules.xml`, `full_backup_content.xml` | Android Keystore identity wrapping (excluded from Auto Backup / device transfers to prevent keystore mismatch), Storage Access Framework (`ACTION_OPEN_DOCUMENT_TREE` pre-creating `Download/PeerBolt`) zero-copy file descriptors, Foreground Service + WakeLock lifecycle, Quick Settings clipboard tile, interactive notification actions, ZXing QR scanning, and Wi-Fi link speed hints (without storing SSID/BSSID). |
| **Linux (C++ / GTK)** | `main.cc`, `my_application.cc`, `my_application.h`, `linux_platform_plugin.cc`, `linux_platform_plugin.h` | Linux Secret Service (`libsecret`) identity keywrap, GTK window/tray lifecycle, and desktop file reveal. |
| **Windows (C++ / Win32)** | `firewall_and_dpapi_plugin.cpp`, `windows_notifications.cpp`, `flutter_window.cpp`, `win32_window.cpp` | Windows DPAPI (`CryptProtectData` / `CryptUnprotectData`) keywrap, native Windows toast notifications, and firewall rule integration. |
| **macOS (Swift)** | `AppDelegate.swift`, `MainFlutterWindow.swift`, `PeerBoltPlugin.swift` | macOS Keychain Services keywrap (with ad-hoc Login Keychain fallback), App Sandbox bookmark handling, and Finder reveal. |
| **iOS (Swift, Preview)** | `PeerBoltPlugin.swift`, `PrivacyInfo.xcprivacy` | Engine/Keychain/AWDL bridge prepared in-tree; iOS app is not yet shipped. |

---

## 5. Persistent Local State & Fail-Closed Identity

All binary persistence formats carry explicit 8-byte versioned headers (`magic[4] || u16 version || reserved[2]`) for clean forward migration:

| Artifact | Magic / Format | Purpose & Security Invariant |
| :--- | :--- | :--- |
| `identity.key.wrapped` | `PBI1` v1 (OS-wrapped) | Device X25519 private key wrapped by OS secure storage (excluded from Android Auto Backup via `data_extraction_rules.xml` / `full_backup_content.xml`). **Release builds fail closed** (`require_wrapped_identity = true`) and offer an explicit confirmed **Reset Device Identity** recovery flow rather than silently writing plaintext keys. |
| `trust.bin` | `PBT1` v1 | Paired peer public keys, trust levels (`Unknown`, `Verified`, `Trusted`, `Blocked`), and per-peer `AutoAcceptPolicy`. |
| `.peerbolt.journal` | `PBJ1` v1 (+ 57 B CRC32C records) | Crash-safe resume state (stored in app-private storage on Android SAF builds, or in the destination folder on desktop). |
| `clipboard_pending/` | Ephemeral directory | Incoming clipboard text/images/files isolated from Downloads/Gallery with a background **15-minute TTL sweeper** (`pb-core/src/engine.rs`) unless explicitly saved via **Save to Downloads**. |
| `peerbolt.log` | Rolling text (`2.5 MB × 2 = 5 MB` cap) | Sanitized diagnostics ring (`DIAGNOSTICS_CAPACITY = 5,000` in-memory entries); usernames, home paths, and IPv4 addresses are redacted by default. |
