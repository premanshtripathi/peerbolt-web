// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

export const MAX_STATS_BODY_BYTES = 512;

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

export const ALLOWED_ERROR_CODES: ReadonlySet<string> = new Set([
  'none',
  'unknown',
  'E_PROTOCOL',
  'E_VERSION',
  'E_AUTH',
  'E_REJECTED',
  'E_BUSY',
  'E_NO_SPACE',
  'E_PATH_INVALID',
  'E_LIMIT',
  'E_HASH_MISMATCH',
  'E_IO',
  'E_CANCELLED',
  'E_TIMEOUT',
  'E_SOURCE_CHANGED',
  'E_UNSUPPORTED',
  'E_UNKNOWN',
  'cancelled',
  'timeout',
  'io_error',
  'auth_failed',
  'network_error',
  'storage_error',
  'protocol_error',
  'rejected',
  'busy',
  'no_space',
  'hash_mismatch',
  'source_changed',
  'unsupported',
  'limit_exceeded',
]);

const APP_VER_RE = /^(?:unknown|[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{1,2}(?:-(?:dev|alpha|beta|rc)(?:\.[0-9]{1,2})?)?)$/;
const HEX_WIRE_ERROR_RE = /^0x[0-9A-F]{2}$/;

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

function isAllowedErrorCode(code: string): boolean {
  return ALLOWED_ERROR_CODES.has(code) || HEX_WIRE_ERROR_RE.test(code);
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
      return { ok: false, status: 400, reason: `disallowed_key:${key}` }; } if (typeof record[key] !== 'string') { return { ok: false, status: 400, reason: `non_string_value:${key}` };
    }
  }

  const app_ver = (record['app_ver'] as string).trim();
  const os = (record['os'] as string).trim().toLowerCase();
  const event = (record['event'] as string).trim();
  const error_code = (record['error_code'] as string).trim();
  const transport = (record['transport'] as string).trim();
  const size_bucket = (record['size_bucket'] as string).trim();
  const speed_bucket = (record['speed_bucket'] as string).trim();

  if (!APP_VER_RE.test(app_ver)) return { ok: false, status: 400, reason: 'invalid_app_ver' };
  if (!ALLOWED_OS.has(os)) return { ok: false, status: 400, reason: 'invalid_os' };
  if (!ALLOWED_EVENTS.has(event)) return { ok: false, status: 400, reason: 'invalid_event' };
  if (!isAllowedErrorCode(error_code)) return { ok: false, status: 400, reason: 'invalid_error_code' };
  if (!ALLOWED_TRANSPORTS.has(transport)) return { ok: false, status: 400, reason: 'invalid_transport' };
  if (!ALLOWED_SIZE_BUCKETS.has(size_bucket)) return { ok: false, status: 400, reason: 'invalid_size_bucket' };
  if (!ALLOWED_SPEED_BUCKETS.has(speed_bucket)) return { ok: false, status: 400, reason: 'invalid_speed_bucket' };

  return {
    ok: true,
    data: { app_ver, os, event, error_code, transport, size_bucket, speed_bucket },
  };
}

export function utcDayString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
