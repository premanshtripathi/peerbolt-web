// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import {
  MAX_STATS_BODY_BYTES,
  retentionCutoffDay,
  utcDayString,
  validateStatsPayload,
} from './stats.ts';

export interface CoarseRateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  readonly STATS_DB: D1Database;
  /** Optional zero-IP Workers Rate Limiting binding (global budget circuit breaker). */
  readonly STATS_RATE_LIMITER?: CoarseRateLimiter;
}

const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), usb=(), serial=(), hid=(), bluetooth=(), payment=(), browsing-topics=()',
};

const UPSERT_DAILY_STATS_SQL = `INSERT INTO daily_stats_v1
  (day_utc, app_ver, os, event, error_code, transport, size_bucket, speed_bucket, count)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1)
ON CONFLICT (day_utc, app_ver, os, event, error_code, transport, size_bucket, speed_bucket)
DO UPDATE SET count = count + 1;`;

const PRUNE_OLD_STATS_SQL = `DELETE FROM daily_stats_v1 WHERE day_utc < ?1;`;

function logInternalError(event: string, route: string, err: unknown): void {
  const errorName = err instanceof Error ? err.name : 'UnknownError';
  const rawMessage = err instanceof Error ? err.message : String(err);
  // Strictly internal fault metadata only — never log headers, client IPs, User-Agents, or request bodies.
  console.error(
    JSON.stringify({
      level: 'error',
      event,
      route,
      error_name: errorName.slice(0, 64),
      error_message: rawMessage.replace(/[\r\n]+/g, ' ').slice(0, 200),
    })
  );
}

function buildHeaders(extra?: Record<string, string>): Headers {
  const headers = new Headers(BASE_SECURITY_HEADERS);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      headers.set(key, value);
    }
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(extraHeaders),
  });
}

type BoundedBodyResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly status: number; readonly reason: string };

async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<BoundedBodyResult> {
  if (!body) {
    return { ok: false, status: 400, reason: 'empty_body' };
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, reason: 'payload_too_large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, reason: 'body_read_failed' };
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    return { ok: false, status: 400, reason: 'empty_body' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(merged);
    return { ok: true, text };
  } catch {
    return { ok: false, status: 400, reason: 'invalid_utf8' };
  }
}

async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === '/api/v1/health') {
    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers: buildHeaders() });
    }
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
    }
    return jsonResponse({ status: 'ok', api: 'v1' }, 200);
  }

  if (url.pathname !== '/api/v1/stats') {
    return jsonResponse({ error: 'not_found' }, 404);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  }

  // Strictly enforce JSON media type; never read CF-Connecting-IP, X-Forwarded-For, or User-Agent.
  const contentType = (request.headers.get('content-type') ?? '').trim().toLowerCase();
  const mediaType = contentType.split(';', 1)[0]?.trim() ?? '';
  if (mediaType !== 'application/json') {
    return jsonResponse({ error: 'unsupported_media_type' }, 415);
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    if (!/^[0-9]+$/.test(contentLengthHeader.trim())) {
      return jsonResponse({ error: 'invalid_content_length' }, 400);
    }
    const declaredLength = Number.parseInt(contentLengthHeader.trim(), 10);
    if (declaredLength > MAX_STATS_BODY_BYTES) {
      return jsonResponse({ error: 'payload_too_large' }, 413);
    }
  }

  const bodyResult = await readBoundedBody(request.body, MAX_STATS_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.reason }, bodyResult.status);
  }

  const validation = validateStatsPayload(bodyResult.text);
  if (!validation.ok) {
    return jsonResponse({ error: validation.reason }, validation.status);
  }

  const ev = validation.data;

  // Optional zero-IP global/OS circuit breaker (per-IP limiting is enforced by Cloudflare Edge WAF).
  if (env.STATS_RATE_LIMITER) {
    const verdict = await env.STATS_RATE_LIMITER.limit({ key: `stats-v1:${ev.os}` });
    if (!verdict.success) {
      return jsonResponse({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });
    }
  }

  const dayUtc = utcDayString();

  try {
    await env.STATS_DB.prepare(UPSERT_DAILY_STATS_SQL)
      .bind(
        dayUtc,
        ev.app_ver,
        ev.os,
        ev.event,
        ev.error_code,
        ev.transport,
        ev.size_bucket,
        ev.speed_bucket
      )
      .run();
  } catch (err) {
    logInternalError('d1_write_failed', '/api/v1/stats', err);
    return jsonResponse({ error: 'storage_unavailable' }, 503);
  }

  return new Response(null, { status: 204, headers: buildHeaders() });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleApiRequest(request, env);
    } catch (err) {
      logInternalError('unhandled_worker_exception', '/api', err);
      return jsonResponse({ error: 'internal_error' }, 500);
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const cutoff = retentionCutoffDay();
    try {
      await env.STATS_DB.prepare(PRUNE_OLD_STATS_SQL).bind(cutoff).run();
    } catch (err) {
      logInternalError('d1_prune_failed', 'cron:weekly', err);
    }
  },
};
