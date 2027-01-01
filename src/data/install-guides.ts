// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

export interface InstallStep {
  readonly title: string;
  readonly body: string;
  readonly command?: string;
  readonly commandLabel?: string;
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
      '16 KB ELF page-aligned arm64-v8a build with Android Keystore hardware keywrap, Scoped Storage (SAF) zero-copy I/O, and Foreground Service transfers.',
    keywrapBackend: 'Android Keystore (Hardware-backed AES-GCM master key)',
    requirements: 'Android 8.0 (API 26) or newer · arm64-v8a device',
    steps: [
      {
        title: 'Choose your trusted install source (or verify the APK on desktop)',
        body: 'When installing from Google Play or F-Droid, the store verifies the APK signing certificate automatically. If sideloading peerbolt-android-arm64.apk directly from GitHub Releases, verify the SHA-256 checksum on your computer before transferring the APK (or inspect it via Termux / a checksum utility) and optionally install over ADB:',
        command: 'sha256sum -c SHA256SUMS.txt --ignore-missing && adb install peerbolt-android-arm64.apk',
        commandLabel: 'bash (desktop + adb)',
      },
      {
        title: 'Install the verified APK on Android',
        body: 'Open peerbolt-android-arm64.apk in your file manager and grant one-time permission to install apps from that source. PeerBolt requires zero root access and zero broad MANAGE_EXTERNAL_STORAGE permission.',
      },
      {
        title: 'Grant local network, notification & destination folder permissions',
        body: 'PeerBolt automatically prepares Download/PeerBolt via Scoped Storage (SAF). Allow Nearby Wi-Fi / Notification prompts so multi-gigabyte background transfers stay alive when the screen locks.',
      },
    ],
    troubleshooting: [
      {
        issue: 'Peers do not appear on campus, hostel, or hotel Wi-Fi',
        fix: 'Public routers often enable AP/Client Isolation. Turn on Android Personal Hotspot (mobile data can stay OFF) and connect your laptop directly—PeerBolt transfers at full local Wi-Fi speed with zero cellular usage.',
      },
      {
        issue: 'Transfer pauses when the screen turns off',
        fix: 'Keep Notification permission enabled for the Foreground Service, and set Settings -> Apps -> PeerBolt -> Battery to Unrestricted on aggressive OEM battery savers.',
      },
    ],
  },
  {
    slug: 'linux',
    osName: 'Linux',
    headline: 'Install PeerBolt on Linux (x64 & ARM64)',
    summary:
      'Self-contained GTK3 bundle with Rust pb-ffi, fail-closed libsecret keyring keywrap, desktop launcher integration, and firewall profiles.',
    keywrapBackend: 'Freedesktop Secret Service (libsecret / GNOME Keyring / KWallet)',
    requirements: 'x64 or ARM64 Linux (GLIBC 2.35+, GTK3, libsecret-1) · DEB, RPM, AppImage & Tarball',
    steps: [
      {
        title: 'Verify SHA-256 and extract the archive',
        body: 'Always verify peerbolt-linux-x64.tar.gz against SHA256SUMS.txt before extracting.',
        command:
          'sha256sum -c SHA256SUMS.txt --ignore-missing && tar -xzf peerbolt-linux-x64.tar.gz',
        commandLabel: 'bash',
      },
      {
        title: 'Ensure libsecret / Secret Service is installed for your distro',
        body: 'PeerBolt fails closed rather than storing unencrypted identity keys on disk. Standard GNOME/KDE desktops already include a Secret Service daemon; install the runtime package for your distribution if missing:',
        command:
          '# Debian / Ubuntu:\nsudo apt install -y libsecret-1-0 gnome-keyring\n# Fedora:\nsudo dnf install -y libsecret gnome-keyring\n# Arch Linux:\nsudo pacman -S --needed libsecret gnome-keyring\n# openSUSE:\nsudo zypper install -y libsecret-1-0 gnome-keyring',
        commandLabel: 'bash (multi-distro)',
      },
      {
        title: 'Permit LAN discovery & transfer ports in UFW or firewalld',
        body: 'Allow TCP 41330-41349 (encrypted control/data), UDP 41318 (PBB1 LAN beacons), and UDP 5353 (mDNS). Packagers can also install the bundled ufw-peerbolt / firewalld-peerbolt.xml and .desktop files from the repository.',
        command:
          '# UFW (Ubuntu / Debian):\nsudo ufw allow 41330:41349/tcp comment "PeerBolt" && sudo ufw allow 41318/udp comment "PeerBolt Beacon" && sudo ufw allow 5353/udp comment "mDNS"\n\n# firewalld (Fedora / Arch / RHEL):\nsudo firewall-cmd --permanent --add-port=41330-41349/tcp --add-port=41318/udp --add-service=mdns && sudo firewall-cmd --reload',
        commandLabel: 'bash (firewall)',
      },
    ],
    troubleshooting: [
      {
        issue: 'Startup fails with Secret Service / keywrap error on i3, Sway, or Hyprland',
        fix: 'Start gnome-keyring-daemon --start --components=secrets in your window manager session init so org.freedesktop.secrets is registered on D-Bus.',
      },
      {
        issue: 'Peers on LAN are unreachable while a VPN is connected',
        fix: 'Enable local network / LAN bypass in your VPN client (WireGuard, OpenVPN, Mullvad, Tailscale) so RFC 1918 subnets bypass the tunnel.',
      },
    ],
  },
  {
    slug: 'windows',
    osName: 'Windows',
    headline: 'Install PeerBolt on Windows (x64 & ARM64)',
    summary:
      'Native x64 and ARM64 Inno Setup installers and portable zip bundles with Windows DPAPI per-user keywrap, native Win32 toast notifications, and multi-stream TCP.',
    keywrapBackend: 'Windows DPAPI (CryptProtectData / CryptUnprotectData)',
    requirements: 'Windows 10 (1903+) or Windows 11 · x64 & ARM64',
    steps: [
      {
        title: 'Verify the ZIP SHA-256 hash automatically in PowerShell',
        body: 'Paste the official 64-character hash from SHA256SUMS.txt into $expected so PowerShell performs an exact match (returns True) instead of eyeballing hex digits:',
        command:
          '$expected = "<PASTE_SHA256_FROM_SHA256SUMS>"\n(Get-FileHash .\\peerbolt-windows-x64.zip -Algorithm SHA256).Hash -ieq $expected',
        commandLabel: 'powershell',
      },
      {
        title: 'Extract and launch peerbolt.exe',
        body: 'Extract into a permanent user directory such as %LOCALAPPDATA%\\PeerBolt and run peerbolt.exe. If SmartScreen prompts on an unsigned open-source release, confirm your SHA-256 check returned True above, then select More info -> Run anyway.',
      },
      {
        title: 'Allow Private Networks in Windows Defender Firewall',
        body: 'Set your LAN/Wi-Fi profile to Private (Settings -> Network & internet), then either run the bundled setup_firewall.bat helper or add the exact rules from an elevated PowerShell prompt:',
        command:
          'New-NetFirewallRule -DisplayName "PeerBolt TCP 41330" -Direction Inbound -Protocol TCP -LocalPort 41330-41349 -Profile Private -Action Allow\nNew-NetFirewallRule -DisplayName "PeerBolt UDP 41318" -Direction Inbound -Protocol UDP -LocalPort 41318 -Profile Private -Action Allow',
        commandLabel: 'powershell (admin)',
      },
    ],
    troubleshooting: [
      {
        issue: 'Other devices cannot discover or reach Windows',
        fix: 'Verify your Wi-Fi or Ethernet network profile is set to Private (not Public), and check Windows Security -> Firewall & network protection -> Allow an app through firewall.',
      },
      {
        issue: 'VPN client intercepts local LAN packets',
        fix: 'Turn on "Allow local network sharing / LAN access" in your VPN client settings.',
      },
    ],
  },
  {
    slug: 'macos',
    osName: 'macOS',
    headline: 'Install PeerBolt on macOS (Universal: Apple Silicon & Intel)',
    summary:
      'Universal (arm64 + x86_64) macOS DMG and app bundle with Keychain Services keywrap, native Finder reveal, and high-throughput LAN/Ethernet transfers.',
    keywrapBackend: 'macOS Keychain Services (Security.framework)',
    requirements: 'macOS 13 Ventura or newer · Universal binary (Apple Silicon arm64 & Intel x86_64)',
    steps: [
      {
        title: 'Verify the archive against SHA256SUMS.txt',
        body: 'Confirm the cryptographic digest matches the official SHA256SUMS.txt file before copying PeerBolt.app into /Applications:',
        command: 'shasum -a 256 -c SHA256SUMS.txt --ignore-missing',
        commandLabel: 'zsh',
      },
      {
        title: 'Clear Gatekeeper quarantine for ad-hoc signed open-source builds',
        body: 'Until Apple Developer notarization is active, macOS quarantines downloaded open-source bundles. Run this only after verifying the SHA-256 hash above:',
        command: 'xattr -dr com.apple.quarantine /Applications/PeerBolt.app',
        commandLabel: 'zsh',
      },
      {
        title: 'Approve Local Network & Keychain prompts',
        body: 'On first launch, allow macOS Local Network discovery and approve login Keychain access so PeerBolt can store its hardware-wrapped identity key.',
      },
    ],
    troubleshooting: [
      {
        issue: 'mDNS peers do not appear on macOS Sequoia (15+)',
        fix: 'Open System Settings -> Privacy & Security -> Local Network and confirm PeerBolt is toggled ON.',
      },
      {
        issue: 'DMG or app shows an unidentified developer warning',
        fix: 'PeerBolt macOS releases are currently ad-hoc signed without Apple notarization. Always verify SHA256SUMS.txt first, then clear the quarantine attribute with xattr -dr com.apple.quarantine /Applications/PeerBolt.app.',
      },
    ],
  },
];
