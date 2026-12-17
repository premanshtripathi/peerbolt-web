// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

type Theme = 'light' | 'dark';
type DetectedOs = 'android' | 'linux' | 'windows' | 'macos';

const OS_CTA_MAP: Readonly<Record<DetectedOs, { readonly label: string; readonly href: string }>> = {
  android: { label: 'Download for Android (ARM64)', href: '/downloads#android' },
  linux: { label: 'Download for Linux (x86_64)', href: '/downloads#linux' },
  windows: { label: 'Download for Windows (x64)', href: '/downloads#windows' },
  macos: { label: 'Download for macOS (Apple Silicon)', href: '/downloads#macos' },
};

function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(next: Theme): void {
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem('pb-theme', next);
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')) {
    btn.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
    const label = btn.querySelector<HTMLElement>('[data-theme-label]');
    if (label) {
      label.textContent = next === 'dark' ? 'Light' : 'Dark';
    }
  }
}

function detectOs(): DetectedOs {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('android')) return 'android';
  if (ua.includes('windows')) return 'windows';
  if (ua.includes('macintosh') || ua.includes('mac os x')) return 'macos';
  return 'linux';
}

function initThemeToggles(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')) {
    btn.addEventListener('click', () => {
      applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
    });
  }
  applyTheme(getTheme());
}

function initMobileNav(): void {
  const menuBtn = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
  const mobileNav = document.querySelector<HTMLElement>('[data-mobile-nav]');
  if (!menuBtn || !mobileNav) return;

  menuBtn.addEventListener('click', () => {
    const expanded = menuBtn.getAttribute('aria-expanded') === 'true';
    menuBtn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
    mobileNav.hidden = expanded;
  });
}

function initCopyButtons(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-copy-text]')) {
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copyText ?? '';
      if (!text || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(text);
        const originalLabel = btn.textContent ?? 'Copy';
        btn.textContent = 'Copied';
        btn.dataset.copied = 'true';
        window.setTimeout(() => {
          btn.textContent = originalLabel;
          delete btn.dataset.copied;
        }, 1600);
      } catch {
        // Clipboard permission denied; leave label unchanged.
      }
    });
  }
}

function initOsRecommendations(): void {
  const detected = detectOs();
  for (const card of document.querySelectorAll<HTMLElement>('[data-os-card]')) {
    if (card.dataset.osCard === detected) {
      card.dataset.recommended = 'true';
      const badge = card.querySelector<HTMLElement>('[data-os-badge]');
      if (badge) badge.hidden = false;
    }
  }

  const heroCta = document.querySelector<HTMLAnchorElement>('[data-hero-download]');
  if (heroCta) {
    const chosen = OS_CTA_MAP[detected];
    heroCta.textContent = chosen.label;
    heroCta.href = chosen.href;
  }
}

initThemeToggles();
initMobileNav();
initCopyButtons();
initOsRecommendations();
