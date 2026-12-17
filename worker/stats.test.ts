// Copyright (C) 2026 Premansh Tripathi
// SPDX-License-Identifier: GPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from './index.ts';
import { validateStatsPayload, utcDayString } from './stats.ts';

const VALID_SAMPLE = {
  app_ver: '1.0.0',
  os: 'android',
  event: 'transfer_completed',
  error_code: 'none',
  transport: 'wifi_5_6ghz',
  size_bucket: '10MB-100MB',
  speed_bucket: '25-75MBps',
} as const;

function createMockEnv(options?: { failDb?: boolean }) {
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
  return { env: { STATS_DB: db } as unknown as Env, calls };
}

test('validator: accepts valid 7-field AnonymousStatsEvent payload', () => {
  const res = validateStatsPayload(JSON.stringify(VALID_SAMPLE));
  assert.equal(res.ok, true);
  if (res.ok) assert.deepEqual(res.data, VALID_SAMPLE);
});

test('validator: accepts hex wire error code and dev semver', () => {
  const res = validateStatsPayload(
    JSON.stringify({
      ...VALID_SAMPLE,
      app_ver: '0.0.1-dev',
      event: 'transfer_failed',
      error_code: '0x09',
      speed_bucket: 'n/a',
    })
  );
  assert.equal(res.ok, true);
});

test('validator: rejects extra PII keys like ip or filename', () => {
  const res = validateStatsPayload(JSON.stringify({ ...VALID_SAMPLE, ip: '1.2.3.4' }));
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 400);
});

test('validator: rejects arbitrary error_code cardinality spam', () => {
  const res = validateStatsPayload(
    JSON.stringify({ ...VALID_SAMPLE, error_code: 'random_user_id_9f8e7d6c' })
  );
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'invalid_error_code');
});

test('validator: rejects unknown transport or SSID leakage', () => {
  const res = validateStatsPayload(
    JSON.stringify({ ...VALID_SAMPLE, transport: 'HomeWiFi_5G' })
  );
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'invalid_transport');
});

test('worker: GET and HEAD /api/v1/health return 200 with security headers', async () => {
  const { env } = createMockEnv();
  const getRes = await worker.fetch(new Request('https://peerbolt.premansh.in/api/v1/health'), env);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(getRes.headers.get('referrer-policy'), 'no-referrer');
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

test('worker: enforces POST method (405 + Allow) and application/json (415)', async () => {
  const { env } = createMockEnv();
  const wrongMethod = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', { method: 'GET' }),
    env
  );
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');

  const wrongType = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    env
  );
  assert.equal(wrongType.status, 415);
});

test('worker: isolates D1 outage behind clean 503 with zero internal error leak', async () => {
  const { env } = createMockEnv({ failDb: true });
  const res = await worker.fetch(
    new Request('https://peerbolt.premansh.in/api/v1/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_SAMPLE),
    }),
    env
  );
  assert.equal(res.status, 503);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, 'storage_unavailable');
});

test('utcDayString formats YYYY-MM-DD cleanly', () => {
  assert.equal(utcDayString(new Date('2026-12-17T08:00:00Z')), '2026-12-17');
});
