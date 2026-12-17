// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

export interface InstallStep {
  readonly title: string;
  readonly body: string;
  readonly command?: string;
}

export interface InstallGuide {
  readonly slug: 'android' | 'linux' | 'windows' | 'macos';
  readonly osName: string;
  readonly headline: string;
  readonly summary: string;
  readonly keywrapBackend: string;
  readonly requirements: string;
  readonly steps: readonly InstallStep[];
  readonly troubleshooting: readonly { readonly issue: string; readonly fix: string }[];
}

export const INSTALL_GUIDES: readonly InstallGuide[] = [
  {
    slug: 'android',
    osName: 'Android',
    headline: 'Install PeerBolt on Android (ARM64)',
    summary:
      '16 KB ELF page-aligned arm64-v8a build with Android Keystore keywrap, Scoped Storage (SAF) zero-copy I/O, and Foreground Service transfers.',
    keywrapBackend: 'Android Keystore (Hardware-backed AES-GCM master key)',
    requirements: 'Android 8.0 (API 26) or newer · arm64-v8a device',
    steps: [
      {
        title: 'Verify the APK checksum before installing',
        body: 'Download peerbolt-android-arm64.apk and SHA256SUMS.txt from the official Downloads page or GitHub Releases, then verify the SHA-256 digest.',
        command: 'sha256sum -c SHA256SUMS.txt --ignore-missing',
      },
      {
        title: 'Install the APK (or install from Google Play / F-Droid when listed)',
        body: 'Open the verified APK on Android and allow your browser or file manager to install packages from this source for this install.',
      },
      {
        title: 'Grant local network & destination folder access',
        body: 'PeerBolt pre-creates Download/PeerBolt via Scoped Storage (SAF) with zero broad MANAGE_EXTERNAL_STORAGE permission. Grant Nearby Wi-Fi / Notification permissions when prompted so large background transfers stay alive.',
      },
    ],
    troubleshooting: [
      {
        issue: 'Peers are not discovered on campus or hotel Wi-Fi',
        fix: 'Public routers often enable AP/Client Isolation. Turn on your Android Personal Hotspot (mobile data can remain OFF) and connect the other device directly—PeerBolt routes over the hotspot subnet with zero internet usage.',
      },
      {
        issue: 'Transfer pauses when the screen locks',
        fix: 'Allow Notification permission so the Android Foreground Service stays active, and set Battery usage for PeerBolt to Unrestricted on aggressive OEM skins.',
      },
    ],
  },
  {
    slug: 'linux',
    osName: 'Linux',
    headline: 'Install PeerBolt on Linux (x86_64)',
    summary:
      'Self-contained GTK3 bundle with Rust pb-ffi, fail-closed libsecret keyring keywrap, and desktop tray integration.',
    keywrapBackend: 'Freedesktop Secret Service (libsecret / GNOME Keyring / KWallet)',
    requirements: 'x86_64 Linux (GLIBC 2.34+, GTK3, libsecret-1-0)',
    steps: [
      {
        title: 'Verify and extract the tarball',
        body: 'Confirm the SHA-256 checksum matches SHA256SUMS.txt before extracting.',
        command:
          'sha256sum -c SHA256SUMS.txt --ignore-missing && tar -xzf peerbolt-linux-x64.tar.gz',
      },
      {
        title: 'Ensure Secret Service (libsecret) is available',
        body: 'PeerBolt fails closed rather than storing unencrypted identity keys on disk. Standard GNOME/KDE desktops already include a Secret Service daemon; minimal window managers need gnome-keyring.',
        command: 'sudo apt install -y libsecret-1-0 gnome-keyring',
      },
      {
        title: 'Allow LAN discovery and transfer ports in your firewall',
        body: 'Permit TCP 41330 (encrypted control/data), UDP 41318 (LAN beacons), and UDP 5353 (mDNS) on your local network interface.',
        command:
          'sudo ufw allow 41330/tcp comment "PeerBolt" && sudo ufw allow 41318/udp comment "PeerBolt Beacon" && sudo ufw allow 5353/udp comment "mDNS"',
      },
    ],
    troubleshooting: [
      {
        issue: 'Startup fails with keywrap / Secret Service error on a minimal WM',
        fix: 'Start gnome-keyring-daemon --start --components=secrets in your session login script so org.freedesktop.secrets is active on D-Bus.',
      },
      {
        issue: 'Using firewalld (Fedora / Arch / RHEL) instead of UFW',
        fix: 'Run: sudo firewall-cmd --permanent --add-port=41330/tcp --add-port=41318/udp --add-service=mdns && sudo firewall-cmd --reload',
      },
    ],
  },
  {
    slug: 'windows',
    osName: 'Windows',
    headline: 'Install PeerBolt on Windows (x64)',
    summary:
      'Portable x64 zip bundle with Windows DPAPI per-user keywrap, native Win32 toast notifications, and multi-stream TCP.',
    keywrapBackend: 'Windows DPAPI (CryptProtectData / CryptUnprotectData)',
    requirements: 'Windows 10 (1903+) or Windows 11 · x64',
    steps: [
      {
        title: 'Verify the ZIP SHA-256 hash in PowerShell',
        body: 'Compare the output against the official digest published in SHA256SUMS.txt.',
        command: 'Get-FileHash .\\peerbolt-windows-x64.zip -Algorithm SHA256',
      },
      {
        title: 'Extract and launch peerbolt.exe',
        body: 'Unzip into a permanent folder (for example %LOCALAPPDATA%\\PeerBolt) and run peerbolt.exe. If Windows SmartScreen warns about an unsigned open-source binary, verify the SHA-256 above first, then choose More info -> Run anyway.',
      },
      {
        title: 'Allow Private Networks in Windows Defender Firewall',
        body: 'When Windows Firewall prompts on first launch, check Private networks. Make sure your Wi-Fi or Ethernet profile is set to Private (Settings -> Network & internet), not Public.',
      },
    ],
    troubleshooting: [
      {
        issue: 'Other devices cannot connect to Windows',
        fix: 'Open Windows Security -> Firewall & network protection -> Allow an app through firewall, and confirm PeerBolt is allowed on Private networks (TCP 41330, UDP 41318).',
      },
      {
        issue: 'VPN client blocks LAN peers',
        fix: 'Enable "Allow local network / LAN sharing" in your VPN client settings so RFC 1918 subnets bypass the VPN tunnel.',
      },
    ],
  },
  {
    slug: 'macos',
    osName: 'macOS',
    headline: 'Install PeerBolt on macOS (Apple Silicon)',
    summary:
      'Universal/ARM64 app bundle with macOS Keychain Services keywrap, native Finder reveal, and direct LAN/Ethernet throughput.',
    keywrapBackend: 'macOS Keychain Services (Security.framework)',
    requirements: 'macOS 13 Ventura or newer · Apple Silicon (arm64)',
    steps: [
      {
        title: 'Verify the archive SHA-256 digest',
        body: 'Confirm the checksum against SHA256SUMS.txt before moving PeerBolt.app to /Applications.',
        command: 'shasum -a 256 peerbolt-macos-arm64.zip',
      },
      {
        title: 'Clear Gatekeeper quarantine for ad-hoc signed open-source builds',
        body: 'Until Apple Developer notarization is active, macOS quarantines downloaded open-source apps. Only run this after verifying the SHA-256 hash.',
        command: 'xattr -dr com.apple.quarantine /Applications/PeerBolt.app',
      },
      {
        title: 'Allow Local Network and Keychain prompts',
        body: 'Approve macOS Local Network discovery permission and allow PeerBolt to store its wrapped identity key in your login Keychain.',
      },
    ],
    troubleshooting: [
      {
        issue: 'mDNS peers do not appear on macOS Sequoia (15+)',
        fix: 'Open System Settings -> Privacy & Security -> Local Network and confirm PeerBolt is toggled ON.',
      },
    ],
  },
];
