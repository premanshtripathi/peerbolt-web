-- Copyright (C) 2026 Premansh Tripathi
-- SPDX-License-Identifier: GPL-3.0-only
-- Frozen v1 zero-PII daily rollup schema matching AnonymousStatsEvent (app/lib/core/anonymous_stats.dart).

CREATE TABLE IF NOT EXISTS daily_stats_v1 (
  day_utc TEXT NOT NULL,
  app_ver TEXT NOT NULL,
  os TEXT NOT NULL,
  event TEXT NOT NULL,
  error_code TEXT NOT NULL,
  transport TEXT NOT NULL,
  size_bucket TEXT NOT NULL,
  speed_bucket TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_utc, app_ver, os, event, error_code, transport, size_bucket, speed_bucket)
);

CREATE INDEX IF NOT EXISTS idx_daily_stats_v1_day ON daily_stats_v1 (day_utc);
