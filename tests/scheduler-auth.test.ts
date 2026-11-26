import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { scheduledSlot } from '../lib/schedule';
import { canonicalCronMessage, nativeCronSignature, nativeCronSlot, NATIVE_CRON_HEADERS, NATIVE_EVALUATION_PATH, verifyNativeCronRequest, type NativeCronPayload } from '../lib/server/scheduler-auth';

const appUrl = 'https://job-hunter-test.vercel.app';
const secret = 'synthetic-unit-test-only-secret-with-at-least-32-bytes';
const now = new Date('2026-11-23T07:00:00.000Z'); // 08:00 Europe/Paris in winter.
const nonce = 'd707dfc2-5ea1-41dd-b93c-ec93891af082';

function payload(date = now): NativeCronPayload {
  return { version: 1, timestamp: String(Math.floor(date.getTime() / 1000)), nonce, slot: scheduledSlot(date) };
}

function signedRequest(data = payload(), options: { url?: string; body?: unknown; signature?: string; nonceHeader?: string } = {}) {
  return new Request(options.url ?? `${appUrl}/api/search/scheduled`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [NATIVE_CRON_HEADERS.timestamp]: data.timestamp,
      [NATIVE_CRON_HEADERS.nonce]: options.nonceHeader ?? data.nonce,
      [NATIVE_CRON_HEADERS.signature]: options.signature ?? nativeCronSignature(data, appUrl, secret),
    },
    body: JSON.stringify(options.body ?? data),
  });
}

test('native signing message exactly matches the SQL newline protocol, independent of JSON order', async () => {
  const data = payload();
  const message = `job-hunter-cron-v1\nPOST\n${appUrl}\n/api/search/scheduled\n1795417200\n${nonce}\n2026-11-23T08:00[Europe/Paris]`;
  assert.equal(canonicalCronMessage(data, appUrl), message);
  const expected = `v1=${createHmac('sha256', secret).update(message, 'utf8').digest('hex')}`;
  assert.equal(nativeCronSignature(data, appUrl, secret), expected);
  const body = { slot: data.slot, nonce: data.nonce, version: 1, timestamp: data.timestamp };
  assert.deepEqual(await verifyNativeCronRequest(signedRequest(data, { body }), { appUrl, secret, now }), data);
});

test('native scheduler accepts a current signed slot in both Paris seasons', async () => {
  for (const date of [now, new Date('2027-06-01T06:00:00Z')]) {
    const data = payload(date);
    assert.match(data.slot!, /T08:00\[Europe\/Paris\]$/);
    assert.deepEqual(await verifyNativeCronRequest(signedRequest(data), { appUrl, secret, now: date }), data);
  }
});

test('native scheduler rejects stale/future requests, tampering, header mismatches and extra JSON', async () => {
  const cases = [
    signedRequest(payload(new Date(now.getTime() - 301_000))),
    signedRequest(payload(new Date(now.getTime() + 301_000))),
    signedRequest(payload(), { body: { ...payload(), slot: '2026-11-23T12:00[Europe/Paris]' } }),
    signedRequest(payload(), { nonceHeader: 'd707dfc2-5ea1-41dd-b93c-ec93891af083' }),
    signedRequest(payload(), { body: { ...payload(), ownerId: 'injected-owner' } }),
    signedRequest(payload(), { signature: `v1=${'0'.repeat(64)}` }),
    signedRequest(payload(), { signature: 'v1=short' }),
  ];
  for (const request of cases) await assert.rejects(verifyNativeCronRequest(request, { appUrl, secret, now }), /could not be verified/);
});

test('native authentication binds the exact HTTPS origin, method and endpoint', async () => {
  for (const url of ['https://other.vercel.app/api/search/scheduled', `${appUrl}/api/search/scheduled?slot=anything`, `${appUrl}/api/search/manual`]) {
    await assert.rejects(verifyNativeCronRequest(signedRequest(payload(), { url }), { appUrl, secret, now }), /could not be verified/);
  }
  await assert.rejects(verifyNativeCronRequest(new Request(`${appUrl}/api/search/scheduled`, { method: 'GET' }), { appUrl, secret, now }), /could not be verified/);
  await assert.rejects(verifyNativeCronRequest(signedRequest(), { appUrl, secret: 'weak', now }), /secret is missing or invalid/);
  await assert.rejects(verifyNativeCronRequest(signedRequest(), { appUrl: 'http://localhost:3000', secret, now }), /exact HTTPS application origin/);
});

test('off-slot native health checks authenticate but cannot claim a collection slot', async () => {
  const date = new Date('2026-11-23T09:00:00Z');
  const data = payload(date);
  assert.equal(data.slot, null);
  assert.equal((await verifyNativeCronRequest(signedRequest(data), { appUrl, secret, now: date })).slot, null);
});

test('evaluation dispatch authenticates its own minute key and cannot be replayed as collection', async () => {
  const date = new Date('2026-11-23T09:42:00Z');
  const data = { ...payload(date), slot: nativeCronSlot(date, NATIVE_EVALUATION_PATH) };
  assert.equal(data.slot, 'evaluation:2026-11-23T09:42Z');
  const headers = {
    [NATIVE_CRON_HEADERS.timestamp]: data.timestamp,
    [NATIVE_CRON_HEADERS.nonce]: data.nonce,
    [NATIVE_CRON_HEADERS.signature]: nativeCronSignature(data, appUrl, secret, NATIVE_EVALUATION_PATH),
  };
  const createRequest = (path = NATIVE_EVALUATION_PATH) => new Request(`${appUrl}${path}`, { method: 'POST', headers, body: JSON.stringify(data) });
  assert.deepEqual(await verifyNativeCronRequest(createRequest(), { appUrl, secret, now: new Date(date.getTime() + 90_000), path: NATIVE_EVALUATION_PATH }), data);
  await assert.rejects(verifyNativeCronRequest(new Request(`${appUrl}/api/search/scheduled`, { method: 'POST', headers, body: JSON.stringify(data) }), { appUrl, secret, now: date }), /could not be verified/);
  const changed = { ...data, slot: 'evaluation:2026-11-23T09:43Z' };
  await assert.rejects(verifyNativeCronRequest(new Request(`${appUrl}${NATIVE_EVALUATION_PATH}`, { method: 'POST', headers, body: JSON.stringify(changed) }), { appUrl, secret, now: date, path: NATIVE_EVALUATION_PATH }), /could not be verified/);
});
