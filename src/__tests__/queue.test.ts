import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backoffMs, createCapture, isDue, markError, markPendingForRetry, markSynced, markSyncing, recoverOnLaunch, MAX_AUTO_ATTEMPTS } from '../queue';

test('new capture starts pending with zero attempts', () => {
  const i = createCapture('photo', 'file:///x.jpg', 'x.jpg', 1000);
  assert.equal(i.state, 'pending'); assert.equal(i.attempts, 0); assert.ok(i.id);
});
test('backoff grows and caps at 30s', () => {
  assert.equal(backoffMs(1), 2000); assert.equal(backoffMs(2), 4000);
  assert.equal(backoffMs(3), 8000); assert.equal(backoffMs(99), 30000);
});
test('error schedules auto-retry, exhausted budget stops auto-retry', () => {
  let i = markSyncing(createCapture('voice', 'f', 'v.m4a', 0));
  i = markError(i, 'HTTP 500', 10_000);
  assert.equal(i.state, 'error'); assert.equal(i.nextRetryAt, 12_000);
  assert.equal(isDue(i, 11_999), false); assert.equal(isDue(i, 12_000), true);
  let j = { ...i, attempts: MAX_AUTO_ATTEMPTS };
  j = markError(j, 'HTTP 500', 10_000);
  assert.equal(j.nextRetryAt, undefined); assert.equal(isDue(j, 999_999), false);
});
test('manual retry resets budget even after exhaustion', () => {
  const i = markPendingForRetry({ ...createCapture('photo','f','x.jpg',0), state:'error', attempts: 99, lastError:'x' });
  assert.equal(i.state, 'pending'); assert.equal(i.attempts, 0); assert.equal(isDue(i), true);
});
test('restart recovery: syncing requeues, others untouched', () => {
  const items = recoverOnLaunch([
    { ...createCapture('photo','f','a.jpg',1), state:'syncing' },
    { ...createCapture('photo','f','b.jpg',2), state:'synced' },
    { ...createCapture('photo','f','c.jpg',3), state:'error', nextRetryAt: 5 },
  ]);
  assert.deepEqual(items.map(i=>i.state), ['pending','synced','error']);
});
test('synced clears error fields', () => {
  const i = markSynced({ ...createCapture('photo','f','x.jpg',0), state:'error', lastError:'x', nextRetryAt: 5 }, 777);
  assert.equal(i.state,'synced'); assert.equal(i.syncedAt,777);
  assert.equal(i.lastError, undefined); assert.equal(i.nextRetryAt, undefined);
});
