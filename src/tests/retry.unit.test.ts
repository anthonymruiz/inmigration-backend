import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpAdapterError, isPermanentStatus, withRetry } from '../services/retry.js';

test('isPermanentStatus treats 4xx (except 408 and 429) as permanent', () => {
  assert.equal(isPermanentStatus(400), true);
  assert.equal(isPermanentStatus(401), true);
  assert.equal(isPermanentStatus(403), true);
  assert.equal(isPermanentStatus(404), true);
  assert.equal(isPermanentStatus(408), false);
  assert.equal(isPermanentStatus(429), false);
  assert.equal(isPermanentStatus(500), false);
  assert.equal(isPermanentStatus(503), false);
  assert.equal(isPermanentStatus(undefined), false);
});

test('withRetry retries transient errors until success', async () => {
  let attempts = 0;
  const failures: number[] = [];
  const value = await withRetry(async () => {
    attempts += 1;
    if (attempts < 3) throw new Error('transient');
    return 'ok';
  }, {
    maxAttempts: 3,
    initialDelayMs: 0,
    onAttemptFailure: (_err, attempt) => failures.push(attempt)
  });
  assert.equal(value, 'ok');
  assert.equal(attempts, 3);
  assert.deepEqual(failures, [1, 2]);
});

test('withRetry does not retry permanent HttpAdapterError', async () => {
  let attempts = 0;
  await assert.rejects(
    withRetry(async () => {
      attempts += 1;
      throw new HttpAdapterError({ status: 400, body: 'bad request', channel: 'email' });
    }, { maxAttempts: 4, initialDelayMs: 0 }),
    /http_email_400/
  );
  assert.equal(attempts, 1);
});

test('withRetry retries retryable 429 and 500 HttpAdapterError', async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts += 1;
    if (attempts === 1) throw new HttpAdapterError({ status: 429, body: 'rate limit', channel: 'email' });
    if (attempts === 2) throw new HttpAdapterError({ status: 502, body: 'gateway', channel: 'email' });
    return 'sent';
  }, { maxAttempts: 3, initialDelayMs: 0 });
  assert.equal(result, 'sent');
  assert.equal(attempts, 3);
});
