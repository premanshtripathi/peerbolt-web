# Build, Packaging, Fuzzing & Profiling Guide

This manual covers building PeerBolt from source, running all verification and fuzzing suites, configuring compile-time distribution flags, producing reproducible release artifacts for Android, Linux, Windows, and macOS, and profiling end-to-end transfer performance.

---

## 1. Prerequisites & Toolchains

### Core Requirements (All Platforms)
* **Rust:** Stable toolchain (`edition = 2021`) with `rustfmt` and `clippy` (`rustup component add rustfmt clippy`).
* **Flutter:** Stable Flutter SDK with target desktop/mobile platforms enabled.
* **Python 3 + Pillow** *(optional)*: Only needed when regenerating 4-OS application icons via `tools/generate_app_icons.py`.

### Platform-Specific Dependencies

| Platform | Required Packages / SDKs |
| :--- | :--- |
| **Linux (Host & Build)** | `clang`, `cmake`, `ninja-build`, `pkg-config`, `libgtk-3-dev`, `libsecret-1-dev`, `liblzma-dev` (Ubuntu/Debian). For portable all-distro tarballs (`GLIBC <= 2.35`), Docker with `ubuntu:22.04`. |
| **Android (on Linux/macOS)** | Android SDK (`compileSdk`/`targetSdk` 36), Android NDK **r27+** (required for 16 KB ELF page alignment), JDK 17, `rustup target add aarch64-linux-android`, and `cargo-ndk` (v4.x). |
| **Windows (10 / 11)** | Visual Studio 2022 Build Tools (**Desktop development with C++**), Windows 10/11 SDK, and Rust MSVC target (`x86_64-pc-windows-msvc`). |
| **macOS (Apple Silicon / Intel)** | Xcode Command Line Tools, CocoaPods, and `aarch64-apple-darwin` (and/or `x86_64-apple-darwin`) Rust target. |

---

## 2. Everyday Development & Verification Workflow

Always build release `pb-ffi` and `pb-cli` before running `flutter test`—several Flutter integration tests dynamically load `libpeerbolt_ffi.{so,dll,dylib}` and invoke the release `peerbolt` binary to verify real Ed25519 manifest signing and FFI round-trips.

```bash
# 1. Rust formatting, strict Clippy lints, full workspace tests, and release FFI/CLI
cd core
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo build --release -p pb-ffi -p pb-cli

# 2. Verify docs/protocol.json remains byte-for-byte synced with pb-proto
cargo test -p pb-proto --test protocol_json_sync

# 3. Flutter localization codegen, static analysis, and unit/widget test suite
cd ../app
flutter pub get
flutter gen-l10n
flutter analyze
flutter test

# 4. Android Kotlin compile & JVM unit tests (requires one prior `flutter build apk` on a fresh clone to bootstrap ./gradlew)
cd android
./gradlew :app:compileReleaseKotlin :app:testDebugUnitTest
```

> **Low-RAM Tip:** On machines with <= 16 GB RAM, cap Cargo and Flutter parallelism (`cargo test --workspace -j 4`, `cargo build --release -p pb-ffi -p pb-cli -j 4`, `flutter test -j 2`) and keep `CARGO_TARGET_DIR` on disk rather than `/tmp` (`tmpfs`).

### Regenerating 4-OS App Icons

```bash
python3 tools/generate_app_icons.py
```

---

## 3. Compile-Time Configuration & Packager Kill Switches

All branding, update endpoints, and privacy kill switches are centralized in `app/lib/core/brand_config.dart` and Cargo features in `core/crates/{pb-core,pb-ffi}/Cargo.toml`.

### Complete `--dart-define` Reference

| Flag | Type | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `DISTRIBUTION_CHANNEL` | `String` | `github` | Channel identifier (`github`, `play`, `fdroid`, `direct`). Setting `play` restricts update prompts strictly to Google Play (`play.google.com`) and never links external APKs. |
| `SITE_DOMAIN` | `String` | `peerbolt.premansh.in` | Base host used to derive `websiteUrl`, `privacyPolicyUrl`, `downloadsUrl`, and default `updatesManifestUrl`. |
| `REPO_URL` | `String` | `https://github.com/premanshtripathi/peerbolt` | Source repository URL and default base for `issueTrackerUrl`. |
| `ISSUE_TRACKER_URL` | `String` | `""` (`$REPO_URL/issues/new`) | Overrides the in-app "Report an Issue" destination. |
| `UPDATES_MANIFEST_URL` | `String` | `""` (`https://$SITE_DOMAIN/updates.json`) | Primary HTTPS URL for static update manifest checks. |
| `FALLBACK_UPDATES_MANIFEST_URL` | `String` | `https://peerbolt.github.io/updates.json` | Secondary mirror checked only when the primary manifest URL is unreachable. |
| `UPDATES_MANIFEST_PUBKEY_HEX` | `String` | `""` | 64-char lowercase hex Ed25519 public key. When non-empty (required for production releases), unsigned or invalidly signed manifests are rejected; verified manifests may redirect to any valid public HTTPS host for seamless domain migrations. |
| `DISABLE_UPDATE_CHECK` | `bool` | `false` | Compile-time kill switch that strips all `updates.json` networking. |
| `DISABLE_TELEMETRY` | `bool` | `false` | Compile-time kill switch that strips all optional anonymous stats networking in Dart. Pair with Cargo `--features disable-telemetry`. |
| `STATS_ENDPOINT_URL` | `String` | `""` | HTTPS endpoint for opt-in zero-PII stats. Empty string acts as a silent no-op even if opted in. |

### Cargo Feature Flags

* `pb-core` / `pb-ffi` feature **`disable-telemetry`**: Sets `pb_core::diagnostics::is_telemetry_compiled_out() == true` and compiles out optional telemetry emission in Rust.

### Standard Packager Recipes

* **F-Droid / Zero-Network Distro Build (Flatpak, Debian, AUR):**
  ```bash
  cargo build --release -p pb-ffi --features disable-telemetry
  flutter build apk --release --target-platform android-arm64 \
    --dart-define=DISTRIBUTION_CHANNEL=fdroid \
    --dart-define=DISABLE_TELEMETRY=true \
    --dart-define=DISABLE_UPDATE_CHECK=true
  ```
* **Google Play Production Build (`.aab`):**
  ```bash
  flutter build appbundle --release \
    --dart-define=DISTRIBUTION_CHANNEL=play \
    --dart-define=UPDATES_MANIFEST_PUBKEY_HEX=<64-char-hex-pubkey>
  ```
* **GitHub Release Production Build:**
  ```bash
  flutter build linux --release \
    --dart-define=DISTRIBUTION_CHANNEL=github \
    --dart-define=UPDATES_MANIFEST_PUBKEY_HEX=<64-char-hex-pubkey>
  ```

---

## 4. Platform Release Build Playbooks

### 4.1 Android (`arm64-v8a` APK / Play AAB)

> **NDK Platform Flag Note:** `pb-ffi/build.rs` links `libandroid.so` for `android_setsocknetwork` (requires Android API >= 23). In `cargo-ndk` v4.x, pass **`--platform 24`** (or `-P 24`) — never lowercase `-p 24`, which collides with Cargo's `--package` flag.

```bash
# 1. Cross-compile pb-ffi for arm64-v8a with 16 KB ELF page-size alignment
cd core
RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384" \
  cargo ndk --platform 24 -t arm64-v8a -o ../app/android/app/src/main/jniLibs \
  build --release -p pb-ffi

# 2. Verify every ELF PT_LOAD segment is >= 16 KB (0x4000) aligned
cd ..
./tools/check_16kb_alignment.sh app/android/app/src/main/jniLibs/arm64-v8a/libpeerbolt_ffi.so

# 3. Build release APK (bootstraps ./gradlew on fresh clones; replace `apk` with `appbundle` for Google Play)
(cd app && flutter pub get && flutter gen-l10n && \
  flutter build apk --release --target-platform android-arm64)

# 4. Run Android Kotlin compile & JVM unit tests
(cd app/android && ./gradlew :app:compileReleaseKotlin :app:testDebugUnitTest)
```

### 4.2 Portable Linux (`x86_64`, `GLIBC <= 2.35`)

Building directly on Ubuntu 24.04+ links symbols against `GLIBC 2.38+`, preventing the tarball from running on Ubuntu 22.04, Debian 12, or RHEL 9. Build inside an **Ubuntu 22.04 container** (or equivalent glibc 2.35/2.34 sysroot) for portable binaries:

```bash
# Inside an Ubuntu 22.04 build container (with Rust + Flutter + GTK3/libsecret dev libs):
(cd core && cargo build --release -p pb-ffi -p pb-cli)
(cd app && flutter pub get && flutter gen-l10n && flutter build linux --release)

# Verify maximum required GLIBC symbol version
objdump -T app/build/linux/x64/release/bundle/lib/libpeerbolt_ffi.so \
  | grep -oE 'GLIBC_[0-9]+\.[0-9]+' | sort -Vu | tail -n 5
```

Desktop integration and firewall helpers are provided under `tools/packaging/linux/`:
* `in.premansh.peerbolt.desktop` — FreeDesktop `.desktop` launcher entry.
* `ufw-peerbolt` — UFW application profile (`41330:41349/tcp`, `41318/udp`, `5353/udp`).
* `firewalld-peerbolt.xml` — `firewalld` service definition.

### 4.3 Windows (`x86_64` Native MSVC Zip)

Run from PowerShell on Windows 10/11 with Visual Studio Build Tools installed:

```powershell
cd core
cargo build --release -p pb-ffi -p pb-cli

cd ..\app
flutter pub get
flutter gen-l10n
flutter build windows --release
```

Assemble the portable `.zip` with:
1. All files from `app\build\windows\x64\runner\Release\` (including `peerbolt.exe`, `peerbolt_ffi.dll`, Flutter engine DLLs, and `data/`).
2. `core\target\release\peerbolt.exe` renamed to `peerbolt-cli.exe` (optional headless CLI companion).
3. `tools\packaging\windows\setup_firewall.bat` (optional one-click Windows Defender Firewall inbound rule helper for TCP `41330` and UDP `41318`).
4. Redistributable MSVC runtime DLLs (`vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll`) alongside the executable so fresh Windows installs do not require a separate VC++ Redistributable download.

### 4.4 macOS (`arm64` App Bundle)

```bash
# 1. Build universal or arm64 Rust FFI library
(cd core && cargo build --release -p pb-ffi --target aarch64-apple-darwin)

# 2. Build Flutter macOS release bundle
(cd app && flutter pub get && flutter gen-l10n && flutter build macos --release)

# 3. Embed libpeerbolt_ffi.dylib, fix @rpath install_name, sign, and archive
APP="app/build/macos/Build/Products/Release/PeerBolt.app"
mkdir -p "$APP/Contents/Frameworks"
cp core/target/aarch64-apple-darwin/release/libpeerbolt_ffi.dylib "$APP/Contents/Frameworks/"
install_name_tool -id "@rpath/libpeerbolt_ffi.dylib" \
  "$APP/Contents/Frameworks/libpeerbolt_ffi.dylib"
codesign --force --deep --sign - "$APP"
mkdir -p dist
ditto -c -k --sequesterRsrc --keepParent "$APP" dist/peerbolt-macos-arm64.zip
```

*(For public notarized releases, replace `--sign -` with your Apple Developer ID Application identity, enable hardened runtime `--options runtime`, and submit via `xcrun notarytool`.)*

---

## 5. Fuzzing & Security Verification (`core/fuzz/` & `fuzz/`)

PeerBolt maintains eight `cargo-fuzz` (`libFuzzer`) targets across `core/fuzz/` and `fuzz/` covering all untrusted network, crypto, compression, and disk parsers (all 8 executed weekly by `.github/workflows/fuzz.yml`):

| Fuzz Target | File | Attack Surface Covered |
| :--- | :--- | :--- |
| `fuzz_hello_beacon` | `fuzz/fuzz_targets/fuzz_hello_beacon.rs` | 64-byte `PBH1` Hello packets and `<= 128`-byte `PBB1` UDP beacons |
| `fuzz_frame_header` | `fuzz/fuzz_targets/fuzz_frame_header.rs` | 20-byte encrypted frame headers, flag masks, reserved bytes, length bounds |
| `fuzz_control_cbor` | `fuzz/fuzz_targets/fuzz_control_cbor.rs` | CBOR control messages (`OFFER`, `MANIFEST_PAGE`, `CONTROL`, `ERROR`, etc.) |
| `fuzz_path_sanitizer` | `fuzz/fuzz_targets/fuzz_path_sanitizer.rs` | Wire path validation, traversal (`..`), NUL bytes, Windows reserved names, Unicode normalization |
| `fuzz_journal_replay` | `fuzz/fuzz_targets/fuzz_journal_replay.rs` | Versioned `PBJ1` + legacy headerless `.peerbolt.journal` replay & truncation recovery |
| `fuzz_zstd_decompress` | `core/fuzz/fuzz_targets/fuzz_zstd_decompress.rs` | Bounded Zstd streaming decompression and 4 MiB window/bomb caps |
| `fuzz_noise_handshake` | `core/fuzz/fuzz_targets/fuzz_noise_handshake.rs` | Noise_XX / Noise_NNpsk0 handshake message parsing and prologue binding |
| `fuzz_manifest_cbor` | `core/fuzz/fuzz_targets/fuzz_manifest_cbor.rs` | Untrusted `MANIFEST_PAGE` CBOR entry and pack descriptor decoding |

**Running a fuzz target (requires Rust nightly + `cargo-fuzz`):**

```bash
cd fuzz
cargo +nightly fuzz run fuzz_control_cbor -- -max_total_time=120
cargo +nightly fuzz run fuzz_path_sanitizer -- -max_total_time=120
```

In addition, `pb-testkit` runs deterministic fuzz smoke tests and chaos/kill-loop recovery tests on stable Rust as part of `cargo test --workspace`.

---

## 6. Repository Tooling (`tools/`)

| Tool | Purpose |
| :--- | :--- |
| `tools/check_16kb_alignment.sh` | Verifies ELF `PT_LOAD` `p_align >= 0x4000` (16 KB) for Android 15+ Play compliance. |
| `tools/bisect_perf.sh` | Automated `git bisect` helper running `peerbolt bench` to isolate throughput regressions. |
| `tools/generate_app_icons.py` | Generates all 4-OS app icons plus Android adaptive/monochrome/notification drawables. |
| `tools/packaging/linux/` | FreeDesktop `.desktop` file, `ufw-peerbolt`, and `firewalld-peerbolt.xml`. |
| `tools/packaging/windows/setup_firewall.bat` | Interactive Windows Defender Firewall inbound rule helper. |
| `tools/toggle_legacy_mlkit_scanner.sh` | Switches between FOSS ZXing QR scanning (default) and optional legacy ML Kit scanner files under `tools/legacy_mlkit_scanner/`. |

---

## 7. Performance Profiling & Benchmarking Guide

Always isolate **(1) raw network ceiling**, **(2) storage ceiling**, and **(3) PeerBolt CPU/async/crypto overhead** before tuning or reporting numbers. Every benchmark report should record:
* **Transport medium:** e.g., Wi-Fi 6 (80 MHz / 160 MHz), 1 Gbps / 2.5 Gbps Ethernet, USB-Ethernet, or USB tethering.
* **Storage tier:** NVMe SSD, SATA SSD, UFS 3.1/4.0, or eMMC.
* **Workload:** Single large incompressible file (e.g., 1–4 GiB random bytes) vs. many small files (e.g., 2,000 × 32 KiB).
* **Parallelism & hardware:** Data connection count, OS versions, and CPU models on both ends.

### 7.1 Establish the Network Ceiling (`iperf3`, `ss -ti`, `iw`)

1. **Measure raw TCP bandwidth (1 stream vs. 4 parallel streams):**
   ```bash
   # Receiver
   iperf3 -s

   # Sender
   iperf3 -c <receiver-ip> -t 15 -P 1
   iperf3 -c <receiver-ip> -t 15 -P 4
   ```
   *Signal to check:* If `iperf3 -P 4` matches PeerBolt's throughput within ~5–10%, you are network-bound, not engine-bound.

2. **Inspect live TCP socket internals during an active PeerBolt transfer:**
   ```bash
   watch -n 1 "ss -ti '( dport = :41330 or sport = :41330 )'"
   ```
   *Signals to check:* Watch `cwnd`, `rtt`, `retrans`, `pacing_rate`, `send`, and `rwnd_limited` / `sndbuf_limited`. Rising `retrans` indicates Wi-Fi contention or router bufferbloat; persistent `rwnd_limited` indicates receiver disk or app backpressure.

3. **Check Linux Wi-Fi PHY link rate and retries:**
   ```bash
   iw dev <wifi-iface> link
   iw dev <wifi-iface> station dump
   ```

### 7.2 Establish the Storage Ceiling (`fio`, `iostat`)

1. **Measure sustained sequential write throughput on the receive filesystem (avoid `/tmp` `tmpfs`):**
   ```bash
   fio --name=pb_seqwrite --ioengine=sync --rw=write --bs=1M --size=2G \
     --direct=1 --filename="$HOME/Downloads/pb_fio_test.bin"
   rm -f "$HOME/Downloads/pb_fio_test.bin"
   ```

2. **Watch disk utilization and `%iowait` during a live transfer:**
   ```bash
   iostat -xz 1
   ```
   *Signal to check:* `%util` near `100%` or high `w_await` during receive confirms the bottleneck is storage flush/commit rather than TCP or crypto.

### 7.3 Profile PeerBolt Engine Overhead (`peerbolt bench`, `perf`, `tokio-console`, `simpleperf`)

* **Reproducible cold-disk benchmark suite (`peerbolt bench prepare | run | clean`):**
  ```bash
  PB=./core/target/release/peerbolt
  # 1. Generate reusable deterministic corpus on real disk (5 GiB + 10,000 small files + 2,021 mixed + 256 MiB JSON)
  "$PB" bench prepare --profile full --dir "$HOME/.cache/peerbolt-bench"

  # 2. Run all stages (B2-B6) with dynamic adaptive streams (0), Fast + Safe durability, and OS cache drop per pass
  sudo "$PB" bench run --profile full --dir "$HOME/.cache/peerbolt-bench" --connections 0 --durability both --drop-caches

  # 3. Reclaim ~5.8 GB corpus when finished
  sudo "$PB" bench clean --dir "$HOME/.cache/peerbolt-bench"
  ```
  The 3-step harness avoids RAM-only `/tmp` `tmpfs` distortion and evicts Linux page/dentry/inode caches before and after every pass. Legacy inline `./core/target/release/peerbolt bench -l 128 -s 500 -c 4` remains supported for quick smoke checks and `tools/bisect_perf.sh` `git bisect` runs.

* **Linux CPU flamegraphs (`perf`):**
  ```bash
  perf record -F 99 -g --call-graph dwarf -p "$(pidof peerbolt)" -- sleep 20
  perf report --stdio | head -n 60
  ```
  *Signals to check:* Compare time spent in `chacha20`/`aes_gcm` (crypto), `blake3` (hashing), `zstd` (compression — should automatically bypass above `300 MB/s` or for `KNOWN_COMPRESSED_EXTENSIONS`), and `pwrite64`/`fsync` (storage).

* **Async task contention (`tokio-console`):**
  Rebuild locally with `RUSTFLAGS="--cfg tokio_unstable"` to inspect Tokio task poll latencies, bounded-channel backpressure, and lock contention between control and data lanes.

* **Android native profiling (`simpleperf`):**
  Use the NDK's `simpleperf/app_profiler.py` against `in.premansh.peerbolt` to profile `libpeerbolt_ffi.so` on device, checking for unnecessary JNI copies, SAF `pwrite` stalls, or thermal throttling.

* **Built-in Stage Timers & Sanitized Diagnostics:**
  Export **Settings → Diagnostics → Export Diagnostics** right after a transfer to inspect per-stage timings, active transport classification, adaptive stream counts, and `tcp_stats` snapshots recorded directly by `pb-core`.
