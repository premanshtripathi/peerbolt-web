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
| **Linux (`x86_64` & `arm64`)** | `clang`, `cmake`, `ninja-build`, `pkg-config`, `libgtk-3-dev`, `liblzma-dev`, `libstdc++-12-dev`, `binutils` (Ubuntu/Debian; `libsecret-1.so.0` is loaded dynamically via `dlopen` at runtime). For portable all-distro packages (`GLIBC <= 2.35`), build inside an `ubuntu:22.04` container; optional `nfpm` (`.deb`/`.rpm`) and `appimagetool` (`.AppImage`). |
| **Android (on Linux/macOS)** | Android SDK (`compileSdk`/`targetSdk` 36), Android NDK **r27+** (required for 16 KB ELF page alignment), JDK 17, `rustup target add aarch64-linux-android`, and `cargo-ndk` (v4.x). |
| **Windows 10 / 11 (`x86_64` & `arm64`)** | Visual Studio 2022/2026 Build Tools (**Desktop development with C++**), Windows 10/11 SDK, Rust MSVC target (`x86_64-pc-windows-msvc` or `aarch64-pc-windows-msvc`), and optional **Inno Setup 6** (`ISCC.exe`) for `-setup.exe` installers. |
| **macOS (Universal `arm64` + `x86_64`)** | Xcode Command Line Tools, CocoaPods, and both `aarch64-apple-darwin` and `x86_64-apple-darwin` Rust targets (merged via `lipo`). |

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

### 4.2 Portable Linux (`x86_64` & `arm64`, `GLIBC <= 2.35`)

Building directly on Ubuntu 24.04+ links newer `GLIBC` symbols (and newer desktop libraries such as `libglycin-2`), preventing binaries from running on Ubuntu 22.04 or Debian 12. Build inside an **`ubuntu:22.04` container** (passing `RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384"` on `arm64` for 16 KB page kernels such as Raspberry Pi 5 and Asahi Linux):

```bash
# Inside an ubuntu:22.04 container (x64 or arm64):
(cd core && cargo build --release -p pb-ffi -p pb-cli)
(cd app && flutter pub get && flutter gen-l10n && flutter build linux --release)

# Verify maximum required GLIBC symbol version (<= 2.35)
objdump -T app/build/linux/x64/release/bundle/lib/libpeerbolt_ffi.so \
  | grep -oE 'GLIBC_[0-9]+\.[0-9]+' | sort -Vu | tail -n 5

# Build single-file AppImage (GUI by default; `--cli ...` invokes bundled peerbolt-cli)
bash tools/packaging/linux/build_appimage.sh \
  app/build/linux/x64/release/bundle \
  core/target/release/peerbolt \
  release-artifacts/peerbolt-linux-x64.AppImage
```

Self-contained packaging assets live under `tools/packaging/linux/`:

- `build_appimage.sh` — FUSE-free `appimagetool` builder supporting both `x86_64` and `aarch64`.
- `nfpm.yaml` — Builds native **`.deb`** (bundling `/etc/ufw/applications.d/peerbolt` and `libgtk-3-0 | libgtk-3-0t64`) and **`.rpm`** (bundling `/usr/lib/firewalld/services/peerbolt.xml`) installing GUI `/opt/peerbolt/peerbolt` and CLI `/opt/peerbolt/peerbolt-cli` with `/usr/bin/` symlinks.
- `in.premansh.peerbolt.desktop`, `ufw-peerbolt`, `firewalld-peerbolt.xml` — Desktop entry and firewall profiles (`41330:41349/tcp`, `41318/udp`, `5353/udp`).

### 4.3 Windows (`x86_64` & `arm64` Self-Contained Installer & Zip)

`app/windows/CMakeLists.txt` invokes CMake's `InstallRequiredSystemLibraries` in `Release`/`Profile` builds so MSVC runtime DLLs (`vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll`) are bundled automatically on both local and CI builds.

```powershell
# Run natively on x64 (x86_64-pc-windows-msvc) or ARM64 (aarch64-pc-windows-msvc)
cd core
cargo build --release -p pb-ffi -p pb-cli

cd ..\app
flutter pub get
flutter gen-l10n
flutter build windows --release
```

Stage `app\build\windows\<x64|arm64>\runner\Release\*` alongside `peerbolt_ffi.dll`, `core\target\release\peerbolt.exe` renamed to `peerbolt-cli.exe`, and `tools\packaging\windows\setup_firewall.bat`, then compile the Inno Setup 6 installer (`tools\packaging\windows\peerbolt.iss`, supporting `/DArchMode=x64compatible` or `/DArchMode=arm64` with automatic `peerbolt://` URI registration and elevated firewall configuration).

### 4.4 macOS (Universal `arm64` + `x86_64` DMG & Zip)

```bash
# 1. Build both Apple Silicon and Intel Rust FFI + CLI binaries
(cd core && \
  cargo build --release --target aarch64-apple-darwin -p pb-ffi -p pb-cli && \
  cargo build --release --target x86_64-apple-darwin -p pb-ffi -p pb-cli)

# 2. Build Flutter macOS release bundle (Universal by default)
(cd app && flutter pub get && flutter gen-l10n && flutter build macos --release)

# 3. Merge via lipo, embed dylib & peerbolt-cli, sign, and build DMG + Zip
bash tools/packaging/macos/build_dmg.sh \
  app/build/macos/Build/Products/Release/PeerBolt.app \
  release-artifacts \
  universal
```

*(By default `build_dmg.sh` ad-hoc signs with `Release.entitlements`. Setting `APPLE_SIGN_IDENTITY` plus `APPLE_ID`, `APPLE_TEAM_ID`, and `APPLE_APP_PASSWORD` enables Developer ID hardened-runtime signing, `xcrun notarytool` submission, and stapling automatically.)*

### 4.5 Manual Multi-OS GitHub Actions Release Pipeline (`.github/workflows/release.yml`)

`.github/workflows/release.yml` is **strictly manual** (`on: workflow_dispatch` only—zero automatic triggers on push, merge, or tag creation). Launching it from **Actions → PeerBolt Release Pipeline → Run workflow** lets you select any combination of targets and run an artifact-only dry run (`publish_release = false`) before publishing:

- **Selectable OS targets:** `Android ARM64` (`.apk` + `.aab`), `Linux x64` & `Linux ARM64` (`.deb`, `.rpm`, `.AppImage`, `.tar.gz` via `ubuntu:22.04` container), `Windows x64` & `Windows ARM64` (`-setup.exe` + `.zip`), and `macOS Universal` (`.dmg` + `.zip`).
- **Dynamic finalization:** Generates Rust & Flutter CycloneDX SBOMs, hashes only the built targets into `SHA256SUMS.txt`, signs via keyless Cosign OIDC (plus optional Minisign), and publishes a GitHub Release only when `publish_release` is explicitly checked.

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
| `tools/packaging/linux/` | `build_appimage.sh`, `nfpm.yaml` (`.deb`/`.rpm`), FreeDesktop `.desktop` file, `ufw-peerbolt`, and `firewalld-peerbolt.xml`. |
| `tools/packaging/windows/` | `peerbolt.iss` (Inno Setup 6 `x64`/`arm64` installer) and `setup_firewall.bat` (scoped Windows Defender Firewall helper). |
| `tools/packaging/macos/` | `build_dmg.sh` (`lipo` universal `libpeerbolt_ffi.dylib` + `peerbolt-cli` embedder, signer, and `.dmg`/`.zip` packager). |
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

* **Reproducible isolated cross-OS benchmark suite (`peerbolt bench prepare | run | compare | clean`):**
  ```bash
  PB=./core/target/release/peerbolt
  # 1. Generate reusable deterministic corpus on real disk (full: 2 GiB large + 5,000 small + mixed + JSON + 512 MiB resume)
  "$PB" bench prepare --profile full --dir "$HOME/.cache/peerbolt-bench"

  # 2. Run all stages (B1-B7) with cache flush, cooldown barriers, and JSON report export
  sudo "$PB" bench run --profile full --dir "$HOME/.cache/peerbolt-bench" \
    --connections 0 --durability both --drop-caches \
    --label "Ubuntu-x64-NVMe" --json ./bench-results/ubuntu.json

  # 3. Compare JSON reports across Linux, Windows, and macOS as a Markdown table
  "$PB" bench compare ./bench-results/ubuntu.json ./bench-results/windows.json ./bench-results/macos.json \
    --markdown ./bench-results/CROSS_OS_BENCHMARKS.md

  # 4. Reclaim corpus when finished
  sudo "$PB" bench clean --dir "$HOME/.cache/peerbolt-bench"
  ```
  The isolated `B1`–`B7` harness avoids RAM-only `/tmp` `tmpfs` distortion, evicts OS caches between passes, and records structured JSON reports for cross-OS regression tracking. Legacy inline `./core/target/release/peerbolt bench -l 128 -s 500 -c 4` remains supported for quick smoke checks and `tools/bisect_perf.sh` `git bisect` runs.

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
