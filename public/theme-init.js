// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only
// @ts-check
'use strict';

(() => {
  try {
    const saved = window.localStorage.getItem('pb-theme');
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.dataset.theme = saved;
    }
  } catch {
    // localStorage may be blocked in strict privacy contexts; keep light default.
  }
})();
