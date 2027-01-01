# Privacy Policy

**Product:** PeerBolt (`in.premansh.peerbolt`)  
**Published URL:** `https://peerbolt.premansh.in/privacy`  
**Last Updated:** 2026-12-28

PeerBolt is designed from the ground up as an **offline-first, serverless, peer-to-peer** file and clipboard sharing application.

---

## 1. Direct Local Transfers (Zero Cloud Intermediaries)

* All file, folder, and clipboard transfers happen **directly between your devices** over your local network (Wi-Fi LAN/Hotspot, Ethernet, USB-Ethernet, or USB tethering).
* Every byte after the initial protocol handshake is end-to-end encrypted using the **Noise Protocol (`Noise_XX` / `Noise_NNpsk0`)** with authenticated encryption (`AES-256-GCM` or `ChaCha20-Poly1305`) and verified with BLAKE3 integrity hashes.
* The developer operates **no file-relay servers, user accounts, or cloud storage**. We never see, store, or have access to your files, folder names, clipboard contents, device identities, or local network addresses.

---

## 2. Data Stored Strictly On Your Device

To operate reliably, PeerBolt stores the following files locally in your device's application data directory (never transmitted to the developer):

| Local Artifact | Purpose & Retention |
| :--- | :--- |
| `identity.key.wrapped` (`PBI1`) | Your device's X25519 key pair, wrapped by OS secure storage (**Android Keystore** — explicitly excluded from Android cloud backups and device transfers — **Windows DPAPI**, **macOS Keychain**, or **Linux Secret Service (`libsecret`)**). |
| `trust.bin` (`PBT1`), `trusted_addrs_v1.json` | Public key fingerprints, per-device auto-accept preferences, and cached last-known LAN addresses for devices you explicitly paired with. |
| `settings.json`, `history.json` | Display name, language, onboarding state, receive folder (including the persistent Android SAF URI permission scoped strictly to the single folder you select), transfer preferences, and local transfer history. |
| `.peerbolt.journal` (`PBJ1`) | Append-only binary hashes of completed transfer segments (stored in app-private storage on Android Scoped Storage builds, or inside the receive folder on desktop) so interrupted transfers resume cleanly. Deleted on clean transfer completion. |
| `clipboard_pending/` | Ephemeral staging folder for incoming clipboard items, isolated from your Downloads/Gallery and **automatically deleted after 15 minutes** unless you tap **Save to Downloads**. |
| `peerbolt.log` | Rolling local diagnostic log capped at **5 MB total** (`2.5 MB × 2` rotating files). Local usernames, home paths, and IPv4 addresses are redacted by default unless you manually enable **Unredacted Debug Logging** in Settings. |

**Typical Local App Data Directories:**
* **Android:** App-private internal storage (`/data/user/0/in.premansh.peerbolt/files/`), automatically erased on uninstall.
* **Linux:** `$XDG_DATA_HOME/in.premansh.peerbolt` (usually `~/.local/share/in.premansh.peerbolt`).
* **Windows:** `%APPDATA%\in.premansh.peerbolt` (or `%LOCALAPPDATA%` per Flutter `path_provider`).
* **macOS:** `~/Library/Application Support/in.premansh.peerbolt`.

---

## 3. Optional Static Update Check (`updates.json`)

* Standard builds include a lightweight, read-only check against a static Ed25519-signed `updates.json` manifest hosted over HTTPS (`autoUpdateCheckEnabled`, toggleable in **Settings**).
* The update check sends **no user ID, device ID, file data, or telemetry payload**—it performs a plain conditional HTTPS `GET` (`ETag`/`304`, 12-hour cooldown, automatic redirects disabled with bounded 2-hop public-HTTPS validation) and compares version strings locally on your device.
* **Zero-Network / Packager Builds:** Disabling automatic update checks in Settings or compiling with `--dart-define=DISABLE_UPDATE_CHECK=true` (used by F-Droid and Flatpak builds; see [`docs/BUILD_AND_DEV.md`](BUILD_AND_DEV.md)) removes update-check networking completely.

---

## 4. Optional Anonymous Usage Stats (Default OFF)

* Anonymous usage statistics are **disabled by default** — zero telemetry requests are made unless you explicitly opt in.
* On first launch (and in **Settings → Privacy & Logging**), you may optionally enable **Anonymous Usage Stats**.
* If you explicitly opt in (and when the stats endpoint is configured via `STATS_ENDPOINT_URL`), the app transmits **strictly** the following 7 coarse, non-identifying fields over HTTPS:

```json
{
  "app_ver": "1.0.0",
  "os": "android",
  "event": "transfer_completed",
  "error_code": "none",
  "transport": "wifi_5_6ghz",
  "size_bucket": "10MB-100MB",
  "speed_bucket": "25-75MBps"
}
```

* **What is NEVER collected:** Filenames, file contents, directory paths, clipboard text/images, device names, peer IDs, IP addresses, Wi-Fi SSIDs, MAC addresses, or advertising identifiers. Incoming IP headers and `User-Agent` strings are discarded at the edge before aggregation.
- **Edge Retention & Abuse Controls:** Accepted events increment daily UTC rollup counters (`daily_stats_v1` in Cloudflare D1), protected by strict 512-byte schema allowlisting and coarse edge rate limiting (`STATS_RATE_LIMITER`, 120 requests / 60 s), with daily rollups automatically pruned after **365 days**.
* **Packager Kill Switch:** Builds compiled with `--dart-define=DISABLE_TELEMETRY=true` and Cargo feature `disable-telemetry` remove optional stats networking completely.

---

## 5. Google Play Data Safety Summary

* **No data shared with third parties.**
* **Zero required data collection:** Core transfers function 100% offline with optional stats disabled by default and static update checks toggleable in Settings (zero personal or device identifiers transmitted).
* **Encryption in transit:** Both static update manifest fetches and any opt-in anonymous metrics use HTTPS exclusively.
* **User control & deletion:** You can disable update checks or optional stats at any time in Settings, clear local history/logs in-app, or delete all local app data by uninstalling the app.

---

## 6. India DPDP Act, 2023 & DPDP Rules, 2025 Alignment

PeerBolt is engineered to align with India's Digital Personal Data Protection (DPDP) Act, 2023 and DPDP Rules, 2025:

* **Data Minimization:** Core P2P transfers never leave your local network, static update checks carry zero personal data, and optional stats contain zero personal data—avoiding personal data collection altogether.
* **Free, Informed, Unconditional Consent:** Optional stats are strictly opt-in (default OFF) via a plain-language itemized notice, and declining has zero effect on app functionality.
* **Easy Withdrawal & Erasure:** Consent can be withdrawn in one tap inside **Settings → Privacy & Logging**, and all local files can be erased immediately from your device.

---

## 7. Contact & Security Disclosures

* **Privacy & Compliance Contact:** `premanshtripathi@gmail.com` (`https://peerbolt.premansh.in/privacy`)
* **Security Vulnerabilities:** Report privately via GitHub Private Vulnerability Reporting (**Security → Advisories → Report a vulnerability**), as detailed in [`SECURITY.md`](../SECURITY.md) and [`docs/SECURITY_MODEL.md`](SECURITY_MODEL.md).
