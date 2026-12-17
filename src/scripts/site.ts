// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

type DetectedOs = 'android' | 'linux' | 'windows' | 'macos' | 'ios' | 'unknown';

interface NavigatorWithUAData extends Navigator {
  readonly userAgentData?: {
    readonly platform?: string;
    readonly mobile?: boolean;
  };
}

interface TransportPreset {
  readonly badge: string;
  readonly streams: string;
  readonly zstd: string;
  readonly ceiling: string;
  readonly note: string;
}

const TRANSPORT_PRESETS: Readonly<Record<string, TransportPreset>> = {
  wifi6: {
    badge: 'Wi-Fi 6 (5/6 GHz) · Direct LAN',
    streams: '4 parallel NNpsk0 streams',
    zstd: 'Adaptive (skips compressed media)',
    ceiling: '~80–120 MB/s real link (engine: 973 MB/s Safe)',
    note: 'Discovers peers via mDNS UDP 5353 + PBB1 UDP 41318, then races TCP 41330 with 50 ms staggered paths.',
  },
  eth25: {
    badge: '2.5 GbE Wired LAN · Zero Hop',
    streams: '6–8 parallel NNpsk0 streams',
    zstd: 'Bypassed on incompressible files',
    ceiling: '~290–310 MB/s wire ceiling',
    note: 'Saturates 2.5 GbE NICs while BLAKE3 subtree hashing runs at 4.89 GB/s and Ring AEAD at 1.82 GB/s.',
  },
  usbc: {
    badge: 'USB-C Tether · Point-to-Point',
    streams: '4 parallel NNpsk0 streams',
    zstd: 'Adaptive (4 MiB receiver window cap)',
    ceiling: '~120–350 MB/s (USB 3.x + UFS/NVMe)',
    note: 'Bypasses congested Wi-Fi routers entirely; Android SAF detaches raw FDs directly into Rust.',
  },
  hotspot: {
    badge: 'Offline Phone Hotspot · Data OFF',
    streams: '4 parallel NNpsk0 streams',
    zstd: 'Adaptive + PBJ1 8 MiB resume journal',
    ceiling: '~45–95 MB/s (zero cellular usage)',
    note: 'Defeats hostel/hotel Wi-Fi AP Isolation with zero internet access and full Noise_XX + SAS verification.',
  },
};

const copyTimers = new WeakMap<HTMLButtonElement, number>();

function announceLive(message: string): void {
  const region = document.getElementById('pb-live-region');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = message;
  }, 20);
}

function setThemeColorMeta(isDark: boolean): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? '#070a10' : '#fafbfc');
  }
}

function applyTheme(theme: 'light' | 'dark', persist: boolean): void {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.dataset.theme = 'dark';
  } else {
    delete document.documentElement.dataset.theme;
  }

  setThemeColorMeta(isDark);

  if (persist) {
    try {
      localStorage.setItem('pb-theme', theme);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  const label = document.querySelector<HTMLElement>('[data-theme-label]');
  if (label) {
    label.textContent = isDark ? 'Light' : 'Dark';
  }

  const btn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
  if (btn) {
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  }
}

function initThemeToggle(): void {
  const isDark = document.documentElement.dataset.theme === 'dark';
  applyTheme(isDark ? 'dark' : 'light', false);

  const btn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
  btn?.addEventListener('click', () => {
    const currentlyDark = document.documentElement.dataset.theme === 'dark';
    applyTheme(currentlyDark ? 'light' : 'dark', true);
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', (ev) => {
      try {
        if (localStorage.getItem('pb-theme')) return;
      } catch {
        // Follow OS preference when storage is unavailable.
      }
      applyTheme(ev.matches ? 'dark' : 'light', false);
    });
  }
}

function initMobileNav(): void {
  const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-mobile-nav]');
  const header = document.querySelector<HTMLElement>('header');
  if (!toggle || !menu) return;

  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', () => {
    setOpen(menu.hidden);
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !menu.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });

  document.addEventListener('click', (ev) => {
    if (menu.hidden || !header) return;
    if (ev.target instanceof Node && !header.contains(ev.target)) {
      setOpen(false);
    }
  });

  menu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });

  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(min-width: 768px)').addEventListener('change', (ev) => {
      if (ev.matches) setOpen(false);
    });
  }
}

async function copyString(value: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to legacy textarea fallback.
    }
  }

  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.className = 'sr-only';
    document.body.appendChild(area);
    area.select();
    const execCmd: unknown = Reflect.get(document, 'execCommand');
    const ok = typeof execCmd === 'function' ? Boolean(execCmd.call(document, 'copy')) : false;
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function initCopyButtons(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-copy-text]');
  buttons.forEach((button) => {
    button.addEventListener('click', async () => {
      const value = button.dataset.copyText;
      if (!value) return;

      if (!button.dataset.copyOriginalLabel) {
        button.dataset.copyOriginalLabel = (button.textContent ?? 'Copy').trim();
      }
      const originalLabel = button.dataset.copyOriginalLabel;

      const existingTimer = copyTimers.get(button);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      const ok = await copyString(value);
      button.textContent = ok ? 'Copied' : 'Copy failed';
      button.dataset.copied = ok ? 'true' : 'false';
      announceLive(ok ? 'Copied to clipboard.' : 'Copy to clipboard failed.');

      const timer = window.setTimeout(() => {
        button.textContent = originalLabel;
        delete button.dataset.copied;
        copyTimers.delete(button);
      }, 1600);
      copyTimers.set(button, timer);
    });
  });
}

function detectOs(): DetectedOs {
  const nav = navigator as NavigatorWithUAData;
  const uaPlatform = (nav.userAgentData?.platform ?? '').toLowerCase();
  const ua = navigator.userAgent.toLowerCase();
  const rawPlatform: unknown = Reflect.get(navigator, 'platform');
  const legacyPlatform = typeof rawPlatform === 'string' ? rawPlatform.toLowerCase() : '';

  // Check mobile iOS / iPadOS BEFORE macOS so iPhones and iPads are never misclassified as macOS.
  if (/iphone|ipad|ipod/.test(ua) || (legacyPlatform === 'macintel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (uaPlatform === 'android' || ua.includes('android')) return 'android';
  if (uaPlatform === 'windows' || ua.includes('windows')) return 'windows';
  if (uaPlatform === 'macos' || ua.includes('macintosh') || ua.includes('mac os x')) {
    return 'macos';
  }
  if (uaPlatform === 'linux' || ua.includes('linux')) return 'linux';
  return 'unknown';
}

function initOsDetection(): void {
  const os = detectOs();
  if (os === 'unknown' || os === 'ios') return;

  const cards = document.querySelectorAll<HTMLElement>('[data-os-card]');
  cards.forEach((card) => {
    if (card.dataset.osCard === os) {
      card.dataset.recommended = 'true';
      const badge = card.querySelector<HTMLElement>('[data-os-badge]');
      if (badge) badge.hidden = false;
    }
  });

  const heroCta = document.querySelector<HTMLAnchorElement>('[data-hero-download]');
  if (!heroCta) return;

  const macosPending = heroCta.dataset.macosStatus === 'pending';
  if (os === 'macos' && macosPending) {
    heroCta.textContent = 'macOS Guide & Build Status';
    heroCta.href = '/install/macos';
    return;
  }

  const labels: Readonly<Record<'android' | 'linux' | 'windows' | 'macos', string>> = {
    android: 'Download for Android (ARM64)',
    linux: 'Download for Linux (x86_64)',
    windows: 'Download for Windows (x64)',
    macos: 'Download for macOS (Apple Silicon)',
  };

  heroCta.textContent = labels[os];
  heroCta.href = `/downloads#${os}`;
}

function initTransportExplorer(): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-transport-tab]');
  if (tabs.length === 0) return;

  const badgeEl = document.querySelector<HTMLElement>('[data-transport-badge]');
  const streamsEl = document.querySelector<HTMLElement>('[data-transport-streams]');
  const zstdEl = document.querySelector<HTMLElement>('[data-transport-zstd]');
  const ceilingEl = document.querySelector<HTMLElement>('[data-transport-ceiling]');
  const noteEl = document.querySelector<HTMLElement>('[data-transport-note]');

  const activate = (key: string) => {
    const preset = TRANSPORT_PRESETS[key];
    if (!preset) return;

    tabs.forEach((tab) => {
      const selected = tab.dataset.transportTab === key;
      tab.setAttribute('aria-selected', String(selected));
    });

    if (badgeEl) badgeEl.textContent = preset.badge;
    if (streamsEl) streamsEl.textContent = preset.streams;
    if (zstdEl) zstdEl.textContent = preset.zstd;
    if (ceilingEl) ceilingEl.textContent = preset.ceiling;
    if (noteEl) noteEl.textContent = preset.note;
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.transportTab;
      if (key) activate(key);
    });
  });
}

initThemeToggle();
initMobileNav();
initCopyButtons();
initOsDetection();
initTransportExplorer();
