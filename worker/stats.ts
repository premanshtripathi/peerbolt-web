// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

export const MAX_STATS_BODY_BYTES = 512;
export const STATS_RETENTION_DAYS = 365;

export const ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'app_ver',
  'os',
  'event',
  'error_code',
  'transport',
  'size_bucket',
  'speed_bucket',
]);

export const ALLOWED_OS: ReadonlySet<string> = new Set([
  'android',
  'linux',
  'windows',
  'macos',
  'ios',
  'unknown',
]);

export const ALLOWED_EVENTS: ReadonlySet<string> = new Set([
  'transfer_completed',
  'transfer_failed',
  'transfer_cancelled',
]);

export const ALLOWED_TRANSPORTS: ReadonlySet<string> = new Set([
  'thunderbolt',
  'ethernet_2_5g_plus',
  'ethernet_1g',
  'usb_tether',
  'hotspot_p2p',
  'wifi_5_6ghz',
  'wifi_2_4ghz',
  'unknown',
]);

export const ALLOWED_SIZE_BUCKETS: ReadonlySet<string> = new Set([
  '0',
  '<1MB',
  '1MB-10MB',
  '10MB-100MB',
  '100MB-1GB',
  '1GB-10GB',
  '>10GB',
]);

export const ALLOWED_SPEED_BUCKETS: ReadonlySet<string> = new Set([
  'n/a',
  '<5MBps',
  '5-25MBps',
  '25-75MBps',
  '75-150MBps',
  '>150MBps',
]);

/**
 * Canonical error codes + alias normalization map so wire codes, lowercase aliases,
 * and Flutter/OS high-level tokens roll up into low-cardinality D1 rows.
 */
const CANONICAL_ERROR_CODES: Readonly<Record<string, string>> = {
  none: 'none',
  unknown: 'unknown',
  E_PROTOCOL: 'E_PROTOCOL',
  E_VERSION: 'E_VERSION',
  E_AUTH: 'E_AUTH',
  E_REJECTED: 'E_REJECTED',
  E_BUSY: 'E_BUSY',
  E_NO_SPACE: 'E_NO_SPACE',
  E_PATH_INVALID: 'E_PATH_INVALID',
  E_LIMIT: 'E_LIMIT',
  E_HASH_MISMATCH: 'E_HASH_MISMATCH',
  E_IO: 'E_IO',
  E_CANCELLED: 'E_CANCELLED',
  E_TIMEOUT: 'E_TIMEOUT',
  E_SOURCE_CHANGED: 'E_SOURCE_CHANGED',
  E_UNSUPPORTED: 'E_UNSUPPORTED',
  E_UNKNOWN: 'E_UNKNOWN',
  network_error: 'network_error',
  storage_error: 'storage_error',
  discovery_timeout: 'discovery_timeout',
  permission_denied: 'permission_denied',
  os_background_limit: 'os_background_limit',
  // Lowercase client aliases:
  protocol_error: 'E_PROTOCOL',
  auth_failed: 'E_AUTH',
  rejected: 'E_REJECTED',
  busy: 'E_BUSY',
  no_space: 'E_NO_SPACE',
  limit_exceeded: 'E_LIMIT',
  hash_mismatch: 'E_HASH_MISMATCH',
  io_error: 'E_IO',
  cancelled: 'E_CANCELLED',
  timeout: 'E_TIMEOUT',
  source_changed: 'E_SOURCE_CHANGED',
  unsupported: 'E_UNSUPPORTED',
  // High-level Flutter/OS tokens emitted by engine_controller.dart:
  NO_DEVICES: 'discovery_timeout',
  DISCOVERY_TIMEOUT: 'discovery_timeout',
  CONNECT_FAILED: 'network_error',
  HOST_UNREACHABLE: 'network_error',
  LINK_LOST: 'network_error',
  DISCONNECTED: 'network_error',
  LOCAL_NETWORK_PERMISSION: 'permission_denied',
  PERMISSION_DENIED: 'permission_denied',
  CODE_MISMATCH: 'E_AUTH',
  SAS_MISMATCH: 'E_AUTH',
  KEY_CHANGED: 'E_AUTH',
  ENOSPC: 'E_NO_SPACE',
  ANDROID_LIMIT: 'os_background_limit',
  FGS_TIMEOUT: 'os_background_limit',
  BACKGROUNDED: 'os_background_limit',
  IOS_SUSPENDED: 'os_background_limit',
};

// Strict SemVer (optional +build metadata stripped before D1 upsert to prevent cardinality fan-out).
const APP_VER_RE =
  /^(?:unknown|[0-9]\.(?:0|[1-9][0-9]?)\.(?:0|[1-9][0-9]?)(?:-(?:dev|(?:alpha|beta|rc)(?:\.[1-9])?))?(?:\+[0-9A-Za-z.-]{1,16})?)$/;

// Strictly matches defined PeerBolt v1 wire error codes (0x01..0x0E) only.
const HEX_WIRE_ERROR_RE = /^0x0[1-9A-E]$/;

export interface ValidatedStatsEvent {
  readonly app_ver: string;
  readonly os: string;
  readonly event: string;
  readonly error_code: string;
  readonly transport: string;
  readonly size_bucket: string;
  readonly speed_bucket: string;
}

export type ValidationResult =
  | { readonly ok: true; readonly data: ValidatedStatsEvent }
  | { readonly ok: false; readonly status: number; readonly reason: string };

function normalizeErrorCode(raw: string): string | null {
  if (Object.hasOwn(CANONICAL_ERROR_CODES, raw)) {
    return CANONICAL_ERROR_CODES[raw] ?? null;
  }
  if (HEX_WIRE_ERROR_RE.test(raw)) {
    return raw;
  }
  return null;
}

export function validateStatsPayload(rawText: string): ValidationResult {
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength === 0) {
    return { ok: false, status: 400, reason: 'empty_body' };
  }
  if (byteLength > MAX_STATS_BODY_BYTES) {
    return { ok: false, status: 413, reason: 'payload_too_large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, status: 400, reason: 'invalid_json' };
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, status: 400, reason: 'expected_json_object' };
  }

  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== ALLOWED_KEYS.size) {
    return { ok: false, status: 400, reason: 'exact_7_keys_required' };
  }

  for (const key of keys) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false, status: 400, reason: 'disallowed_key' };
    }
    if (typeof record[key] !== 'string') {
      return { ok: false, status: 400, reason: 'non_string_value' };
    }
  }

  const rawAppVer = (record['app_ver'] as string).trim();
  const os = (record['os'] as string).trim().toLowerCase();
  const event = (record['event'] as string).trim();
  const rawErrorCode = (record['error_code'] as string).trim();
  const transport = (record['transport'] as string).trim();
  const size_bucket = (record['size_bucket'] as string).trim();
  const speed_bucket = (record['speed_bucket'] as string).trim();

  if (!APP_VER_RE.test(rawAppVer)) {
    return { ok: false, status: 400, reason: 'invalid_app_ver' };
  }
  const app_ver = rawAppVer.split('+', 1)[0] ?? rawAppVer;

  if (!ALLOWED_OS.has(os)) {
    return { ok: false, status: 400, reason: 'invalid_os' };
  }
  if (!ALLOWED_EVENTS.has(event)) {
    return { ok: false, status: 400, reason: 'invalid_event' };
  }

  const error_code = normalizeErrorCode(rawErrorCode);
  if (error_code === null) {
    return { ok: false, status: 400, reason: 'invalid_error_code' };
  }
  if (!ALLOWED_TRANSPORTS.has(transport)) {
    return { ok: false, status: 400, reason: 'invalid_transport' };
  }
  if (!ALLOWED_SIZE_BUCKETS.has(size_bucket)) {
    return { ok: false, status: 400, reason: 'invalid_size_bucket' };
  }
  if (!ALLOWED_SPEED_BUCKETS.has(speed_bucket)) {
    return { ok: false, status: 400, reason: 'invalid_speed_bucket' };
  }

  return {
    ok: true,
    data: { app_ver, os, event, error_code, transport, size_bucket, speed_bucket },
  };
}

export function utcDayString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function retentionCutoffDay(
  now: Date = new Date(),
  retentionDays: number = STATS_RETENTION_DAYS
): string {
  const cutoffMs = now.getTime() - retentionDays * 86_400_000;
  return utcDayString(new Date(cutoffMs));
}
