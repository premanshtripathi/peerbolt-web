// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from './index.ts';
import { retentionCutoffDay, utcDayString, validateStatsPayload } from './stats.ts';

const VALID_SAMPLE = {
  app_ver: '1.0.0',
  os: 'android',
  event: 'transfer_completed',
  error_code: 'none',
  transport: 'wifi_5_6ghz',
  size_bucket: '10MB-100MB',
  speed_bucket: '25-75MBps',
} as const;

function createMockEnv(options?: { failDb?: boolean; rateLimitReject?: boolean }) {
  const calls: { sql: string; binds: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...binds: unknown[]) {
          return {
            async run() {
              if (options?.failDb) {
                throw new Error('simulated_d1_outage');
              }
              calls.push({ sql, binds });
              return { success: true };
            },
          };
        },
      };
    },
  };
  const env = {
    STATS_DB: db,
    ...(options?.rateLimitReject
      ? {
          STATS_RATE_LIMITER: {
            async limit() {
              return { success: false };
            },
          },
        }
      : {}),
  } as unknown as Env;
  return { env, calls };
}

test('validator: accepts valid 7-field AnonymousStatsEvent payload', () => {
  const res = validateStatsPayload(JSON.stringify(VALID_SAMPLE));
  assert.equal(res.ok, true);
  if (res.ok) assert.deepEqual(res.data, VALID_SAMPLE);
});

test('validator: accepts 0x01..0x0E wire hex error code and dev semver', () => {
  const res = validateStatsPayload(
    JSON.stringify({
      ...VALID_SAMPLE,
      app_ver: '0.0.1-dev',
      event: 'transfer_failed',
      error_code: '0x0E',
      speed_bucket: 'n/a',
    })
  );
  assert.equal(res.ok, true);
});

test('validator: normalizes lowercase client error aliases to canonical tokens', () => {
  const res = validateStatsPayload(
    JSON.stringify({ ...VALID_SAMPLE, event: 'transfer_failed', error_code: 'protocol_error' })
  );
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.data.error_code, 'E_PROTOCOL');
});

test('validator: rejects out-of-range hex (0xFF), lowercase hex (0x0a), and leading-zero SemVer', () => {
  for (const bad of ['0x00', '0x0F', '0xFF', '0x0a', 'random_user_id_9f8e']) {
    const res = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, error_code: bad }));
    assert.equal(res.ok, false, `expected ${bad} to be rejected`);
  }
  for (const badVer of ['01.0.0', '1.00.0', '10.0.0', '1.0.0-custom', '']) {
    const res = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, app_ver: badVer }));
    assert.equal(res.ok, false, `expected ${badVer} to be rejected`);
  }
});

test('validator: rejects __proto__ and disallowed keys without reflecting key name', () => {
  const raw =
    '{"app_ver":"1.0.0","os":"android","event":"transfer_completed","error_code":"none","transport":"wifi_5_6ghz","size_bucket":"10MB-100MB","__proto__":"evil_reflected_key"}';
  const res = validateStatsPayload(raw);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 400);
    assert.equal(res.reason, 'disallowed_key');
    assert.equal(res.reason.includes('__proto__'), false);
  }
});

test('validator: rejects non-string value without reflecting key name', () => {
  const res = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, os: 123 }));
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.reason, 'non_string_value');
  }
});

test('validator: rejects unknown transport or whitespace-only values', () => {
  const res1 = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, transport: 'HomeWiFi_5G' }));
  assert.equal(res1.ok, false);
  const res2 = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, os: '   ' }));
  assert.equal(res2.ok, false);
});

test('worker: GET /api returns JSON 404 and OPTIONS /api/v1/stats returns 405 with Allow', async () => {
  const { env } = createMockEnv();
  const rootApi = await worker.fetch(new Request('https://peerbolt.premansh.in/api'), env);
  assert.equal(rootApi.status, 404);
  assert.deepEqual(await rootApi.json(), { error: 'not_found' });

  const opts = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', { method: 'OPTIONS' }),
    env
  );
  assert.equal(opts.status, 405);
  assert.equal(opts.headers.get('allow'), 'POST');
});

test('worker: GET and HEAD /api/v1/health return 200 with full security headers', async () => {
  const { env } = createMockEnv();
  const getRes = await worker.fetch(new Request('https://peerbolt.premansh.in/api/v1/health'), env);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(getRes.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.ok(getRes.headers.get('permissions-policy')?.includes('browsing-topics=()'));
  assert.deepEqual(await getRes.json(), { status: 'ok', api: 'v1' });

  const headRes = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/health', { method: 'HEAD' }),
    env
  );
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');
});

test('worker: POST /api/v1/stats persists only 7 coarse fields + UTC day (never IP or UA)', async () => {
  const { env, calls } = createMockEnv();
  const req = new Request('https://peerbolt.premansh.in/api/v1/stats', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'CF-Connecting-IP': '203.0.113.42',
      'X-Forwarded-For': '198.51.100.7',
      'User-Agent': 'PeerBolt/1.0.0 SecretDeviceName',
    },
    body: JSON.stringify(VALID_SAMPLE),
  });

  const res = await worker.fetch(req, env);
  assert.equal(res.status, 204);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.binds.length, 8);
  const serializedBinds = JSON.stringify(calls[0]?.binds);
  assert.equal(serializedBinds.includes('203.0.113.42'), false);
  assert.equal(serializedBinds.includes('198.51.100.7'), false);
  assert.equal(serializedBinds.includes('SecretDeviceName'), false);
});

test('worker: rejects invalid UTF-8 bytes and invalid Content-Length headers', async () => {
  const { env, calls } = createMockEnv();
  const badUtf8 = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: new Uint8Array([0xff, 0xfe, 0xfd]),
    }),
    env
  );
  assert.equal(badUtf8.status, 400);
  assert.deepEqual(await badUtf8.json(), { error: 'invalid_utf8' });

  const badLen = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '-5' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    env
  );
  assert.equal(badLen.status, 400);
  assert.equal(calls.length, 0);
});

test('worker: rejects streaming >512B body without Content-Length header (413)', async () => {
  const { env, calls } = createMockEnv();
  const oversizedStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(300).fill(97));
      controller.enqueue(new Uint8Array(300).fill(98));
      controller.close();
    },
  });

  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: oversizedStream,
    duplex: 'half',
  } as RequestInit;

  const res = await worker.fetch(new Request('https://peerbolt.premansh.in/api/v1/stats', init), env);
  assert.equal(res.status, 413);
  assert.equal(calls.length, 0);
});

test('worker: enforces application/json (415) and optional coarse rate limiter (429)', async () => {
  const { env } = createMockEnv();
  const wrongType = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    env
  );
  assert.equal(wrongType.status, 415);

  const limited = createMockEnv({ rateLimitReject: true });
  const res429 = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    limited.env
  );
  assert.equal(res429.status, 429);
  assert.equal(res429.headers.get('retry-after'), '60');
  assert.equal(limited.calls.length, 0);
});

test('worker: isolates D1 outage behind clean 503 and runs scheduled 365-day pruning', async () => {
  const { env: failEnv } = createMockEnv({ failDb: true });
  const res = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    failEnv
  );
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'storage_unavailable' });

  const { env: okEnv, calls } = createMockEnv();
  await worker.scheduled({} as ScheduledController, okEnv);
  assert.equal(calls.length, 1);
  assert.ok(calls[0]?.sql.includes('DELETE FROM daily_stats_v1 WHERE day_utc < ?1'));
  assert.match(String(calls[0]?.binds[0]), /^\d{4}-\d{2}-\d{2}$/);
});

test('date helpers format UTC day and 365-day cutoff cleanly', () => {
  const ref = new Date('2026-12-17T08:00:00Z');
  assert.equal(utcDayString(ref), '2026-12-17');
  assert.equal(retentionCutoffDay(ref, 365), '2025-12-17');
});

test('validator: strips +build SemVer metadata and normalizes Flutter OS error codes', () => {
  const pairs: readonly [string, string][] = [
    ['NO_DEVICES', 'discovery_timeout'],
    ['CONNECT_FAILED', 'network_error'],
    ['LOCAL_NETWORK_PERMISSION', 'permission_denied'],
    ['SAS_MISMATCH', 'E_AUTH'],
    ['KEY_CHANGED', 'E_AUTH'],
    ['ENOSPC', 'E_NO_SPACE'],
    ['IOS_SUSPENDED', 'os_background_limit'],
  ];
  for (const [input, expected] of pairs) {
    const res = validateStatsPayload(
      JSON.stringify({ ...VALID_SAMPLE, app_ver: '0.0.1-dev+1', event: 'transfer_failed', error_code: input })
    );
    assert.equal(res.ok, true, `expected ${input} to pass`);
    if (res.ok) {
      assert.equal(res.data.app_ver, '0.0.1-dev');
      assert.equal(res.data.error_code, expected);
    }
  }
});
