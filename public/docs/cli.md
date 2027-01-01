# PeerBolt CLI Reference (`peerbolt`)

The `peerbolt` headless command-line tool (`core/crates/pb-cli`) exposes the same Rust transfer engine, cryptographic handshake, wire parser, and benchmarking harness used by the desktop and mobile applications. It is suited for server/headless Linux hosts, automated LAN throughput testing, wire-packet inspection, and offline release-manifest signing.

---

## Global Usage

```text
Usage: peerbolt [OPTIONS] <COMMAND>

Commands:
  send      Send files to a target device (IP:PORT or peerbolt:// QR URI)
  recv      Receive files from a sender
  discover  Scan local interfaces and discover nearby peers
  inspect   Inspect raw hex packets (Hello, Beacon, FrameHeader)
  bench     Prepare reusable on-disk corpora and run clean localhost benchmarks
  manifest  Offline Ed25519 keygen, signing, and verification for updates.json manifests
  help      Print this message or the help of the given subcommand(s)

Options:
      --worker-threads <WORKER_THREADS>  Override Tokio async worker thread count (0 = all logical CPU cores) [default: 0]
  -h, --help                             Print help
  -V, --version                          Print version
```

---

## Subcommands

### `peerbolt discover`

Scans active local network interfaces and listens for both mDNS (`_peerbolt._tcp.local.`, UDP `5353`) and PeerBolt UDP discovery beacons (`PBB1`, UDP `41318`).

```text
Usage: peerbolt discover [OPTIONS]

Options:
  -w, --wait-secs <WAIT_SECS>  Time in seconds to listen for mDNS and UDP beacons [default: 5]
  -h, --help                   Print help
```

**Example:**

```bash
peerbolt discover --wait-secs 10
```

---

### `peerbolt recv`

Starts a PeerBolt receiver listening for incoming encrypted sessions over TCP (default port `41330`), optionally printing a single-use `peerbolt://j?...` QR pairing URI for out-of-band authentication.

```text
Usage: peerbolt recv [OPTIONS]

Options:
  -p, --port <PORT>  TCP port to listen on [default: 41330]
  -d, --dest <DEST>  Destination directory for received files (defaults to current directory)
  -y, --yes          Automatically accept SAS pairing and incoming transfer offer
  -q, --qr           Print a pairing peerbolt:// QR URI
  -h, --help         Print help
```

**Examples:**

```bash
# Interactive receive with SAS verification prompt into ~/Downloads/PeerBolt
peerbolt recv -d ~/Downloads/PeerBolt

# Print a single-use peerbolt:// QR URI on a custom port
peerbolt recv -p 41330 -d /srv/incoming --qr

# Non-interactive receive for controlled lab/CI testing only
peerbolt recv -d /tmp/pb-recv -y
```

> **Security Warning:** Only use `-y` / `--yes` on isolated test networks or when bootstrapping via a trusted QR URI. On shared or untrusted Wi-Fi networks, omit `-y` so you can verify the Short Authentication String (SAS) out of band before accepting files.

---

### `peerbolt send`

Sends one or more files or directory trees to a receiver identified by `<IP>:<PORT>` or a `peerbolt://j?...` pairing URI. Uses adaptive multi-stream TCP transfer, BLAKE3 integrity verification, and optional adaptive Zstd compression automatically.

```text
Usage: peerbolt send [OPTIONS] --target <TARGET> <PATHS>...

Arguments:
  <PATHS>...  Paths to send (files and/or directories)

Options:
  -t, --target <TARGET>  Target address (e.g., 192.168.1.50:41330 or peerbolt://...)
  -y, --yes              Automatically confirm SAS code without interactive prompt
  -h, --help             Print help
```

**Examples:**

```bash
# Send a single archive and a directory to a LAN peer
peerbolt send --target 192.168.1.50:41330 ./backup.tar.zst ./photos/

# Send using a receiver-generated QR URI
peerbolt send --target "peerbolt://j?v=1&..." ./release-artifacts/
```

---

### `peerbolt inspect`

Decodes a raw hex-encoded PeerBolt wire packet (`Hello` `PBH1`, UDP `Beacon` `PBB1`, or 20-byte `FrameHeader`) into human-readable fields for protocol debugging and conformance checks.

```text
Usage: peerbolt inspect <HEX>

Arguments:
  <HEX>  Hex-encoded packet string
```

**Example (validating the Appendix D.3 golden `FILE_CHUNK` frame header from `docs/protocol.json`):**

```bash
peerbolt inspect 100000000000002A000000000080000000400000
```

Expected fields: `type = 0x10 (FILE_CHUNK)`, `flags = 0x00`, `reserved = 0x0000`, `unit_id = 42`, `offset = 8388608` (8 MiB), `length = 4194304` (4 MiB).

---

### `peerbolt bench`

Prepares deterministic on-disk corpora and runs strictly isolated cross-OS benchmarks (`B1`–`B7`) with cache-eviction and cooldown barriers, structured JSON report export, and Markdown side-by-side comparison. Legacy inline flags (`-l`, `-s`, `-c`) remain supported for quick smoke runs and `tools/bisect_perf.sh`.

```text
Usage: peerbolt bench [OPTIONS] [COMMAND]

Commands:
  prepare  Generate deterministic benchmark files on disk if not already created
  run      Run strictly isolated cross-OS benchmarks (B1-B7) with cache flush & cooldown barriers
  compare  Compare one or more JSON benchmark reports side by side as a Markdown table
  clean    Delete prepared benchmark files and scratch directories from disk
  help     Print this message or the help of the given subcommand(s)

Options:
      --worker-threads <WORKER_THREADS>  Override Tokio async worker thread count (0 = all logical CPU cores) [default: 0]
  -l, --large-mb <LARGE_MB>              Legacy inline run: size of large file in MiB [default: 128]
  -s, --small-count <SMALL_COUNT>        Legacy inline run: number of small files for pack lane [default: 500]
  -c, --connections <CONNECTIONS>        Legacy inline run: number of parallel data connections [default: 4]
  -h, --help                             Print help
```

#### `peerbolt bench prepare`

Generates a reusable deterministic benchmark corpus on disk (skipping valid existing files unless `--force` is passed) and evicts clean source pages where supported.

```text
Usage: peerbolt bench prepare [OPTIONS]

Options:
      --dir <DIR>                        Corpus directory on disk (default: ~/.cache/peerbolt-bench or %LOCALAPPDATA%\peerbolt-bench)
      --worker-threads <WORKER_THREADS>  Override Tokio async worker thread count (0 = all logical CPU cores) [default: 0]
      --profile <PROFILE>                Preset profile: "quick" (128 MiB / 500 files) or "full" (2 GiB / 5,000 files) [default: full]
  -l, --large-mb <LARGE_MB>              Override large file size in MiB (default: 128 quick, 2048 full)
  -s, --small-count <SMALL_COUNT>        Override small-file count (default: 500 quick, 5000 full)
      --resume-mb <RESUME_MB>            Override B7 resume benchmark file size in MiB (default: 64 quick, 512 full)
      --force                            Force regeneration even if valid corpus files already exist on disk
```

#### `peerbolt bench run`

Runs isolated cross-OS benchmarks across `B1` (RAM link speed & full-pipeline ceiling), `B2` (BLAKE3, Noise AES-GCM/ChaCha20, Zstd microbenchmarks), `B3` (large-file disk Fast/Safe peak + adaptive), `B4` (small-file pack lane), `B5` (mixed dual-lane corpus), `B6` (structured JSON Zstd auto-bypass vs. active), and `B7` (50% journaled resume recovery).

```text
Usage: peerbolt bench run [OPTIONS]

Options:
      --dir <DIR>                        Prepared corpus directory on disk
      --worker-threads <WORKER_THREADS>  Override Tokio async worker thread count (0 = all logical CPU cores) [default: 0]
      --profile <PROFILE>                Preset profile expected in corpus: "quick" or "full" [default: full]
      --stages <STAGES>                  Optional comma-separated stage filter (e.g. b1,b2,b3,b4,b5,b6,b7)
  -c, --connections <CONNECTIONS>        Parallel data connections: 0 = peak (4) + adaptive (0) & B1 1..8 sweep, 1..=16 = fixed [default: 0]
      --durability <DURABILITY>          Durability mode for disk transfers: "safe", "fast", or "both" [default: both]
      --no-evict                         Skip per-stage source cache eviction
      --drop-caches                      Also drop Linux page/dentry/inode caches (/proc/sys/vm/drop_caches) before each disk pass (requires root/sudo)
      --cooldown-secs <COOLDOWN_SECS>    Cooldown seconds between isolated disk passes (default: 5 full, 2 quick)
      --json <JSON>                      Write structured JSON benchmark report to this file path
      --label <LABEL>                    Label for this machine/OS in JSON reports and comparison tables (e.g. Ubuntu-NVMe)
```

#### `peerbolt bench compare`

Merges one or more JSON reports generated by `peerbolt bench run --json` into a side-by-side Markdown table.

```text
Usage: peerbolt bench compare [OPTIONS] <FILES>...

Arguments:
  <FILES>...  Paths to JSON reports produced by `peerbolt bench run --json`

Options:
  -m, --markdown <MARKDOWN>              Optional file path to save the generated Markdown table
      --worker-threads <WORKER_THREADS>  Override Tokio async worker thread count (0 = all logical CPU cores) [default: 0]
```

#### `peerbolt bench clean`

Deletes prepared benchmark corpora and temporary scratch directories from disk (`--dir <DIR>`).

**Examples:**

```bash
# Quick inline loopback check (128 MiB large file, 500 small files, 4 connections)
peerbolt bench

# Reproducible isolated B1-B7 cross-OS benchmark with JSON report (Linux)
peerbolt bench prepare --profile full
sudo peerbolt bench run --profile full --dir "$HOME/.cache/peerbolt-bench" \
  --connections 0 --durability both --drop-caches \
  --label "Ubuntu-x64-NVMe" --json ./ubuntu-bench.json

# Compare Linux, Windows, and macOS JSON reports side by side
peerbolt bench compare ./ubuntu-bench.json ./windows-bench.json ./macos-bench.json \
  --markdown ./CROSS_OS_BENCHMARKS.md

peerbolt bench clean
```

---

### `peerbolt manifest`

Offline Ed25519 key generation, signing, and verification utility for PeerBolt's static `updates.json` release manifest. Signatures are domain-separated with the ASCII prefix `peerbolt-updates-manifest-v1\n` (implemented in `pb-crypto::manifest_sig`).

#### `peerbolt manifest keygen`

Generates a new 32-byte (64-char hex) Ed25519 seed and its corresponding 32-byte (64-char hex) public key. Store the seed strictly offline (never commit it to Git or CI logs).

```bash
peerbolt manifest keygen
```

#### `peerbolt manifest sign`

Wraps a raw JSON release payload into a signed `updates.json` envelope containing the payload and Ed25519 signature.

```text
Usage: peerbolt manifest sign --seed-file <SEED_FILE> --input <INPUT> --output <OUTPUT>

Options:
      --seed-file <SEED_FILE>  Path to a file containing the 64-char hex Ed25519 seed
  -i, --input <INPUT>          Input JSON payload file
  -o, --output <OUTPUT>        Output signed updates.json path
```

**Example:**

```bash
peerbolt manifest sign \
  --seed-file ~/.secrets/peerbolt-manifest.seed \
  --input ./updates-payload.json \
  --output ./updates.json
```

#### `peerbolt manifest verify`

Verifies a signed `updates.json` envelope offline against the 64-char lowercase hex Ed25519 public key embedded into production builds via `--dart-define=UPDATES_MANIFEST_PUBKEY_HEX=<64-hex>`.

```text
Usage: peerbolt manifest verify --pubkey <PUBKEY> --input <INPUT>

Options:
      --pubkey <PUBKEY>  64-char lowercase hex Ed25519 public key
  -i, --input <INPUT>    Path to the signed updates.json file
```

**Example:**

```bash
peerbolt manifest verify \
  --pubkey "<64-char-lowercase-hex-pubkey>" \
  --input ./updates.json
```
