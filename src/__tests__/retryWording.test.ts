import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCapture } from '../queue';
import { needsManualRetry, retryStatusText } from '../retryWording';
import type { CaptureItem } from '../types';

const base = createCapture('photo', 'f', 'x.jpg', 0);
const withState = (patch: Partial<CaptureItem>): CaptureItem => ({ ...base, ...patch });

test('pending and first upload wording', () => {
  assert.equal(retryStatusText(withState({ state: 'pending', attempts: 0 })), 'Waiting to upload');
  assert.equal(retryStatusText(withState({ state: 'syncing', attempts: 1 })), 'Uploading… (attempt 1 of 5)');
});

test('auto-retrying wording shows next attempt while budget remains', () => {
  assert.equal(retryStatusText(withState({ state: 'error', attempts: 1 })), 'Auto-retrying… (attempt 2 of 5)');
  assert.equal(retryStatusText(withState({ state: 'syncing', attempts: 3 })), 'Auto-retrying… (attempt 3 of 5)');
  assert.equal(needsManualRetry(withState({ state: 'error', attempts: 4 })), false);
});

test('exhausted wording tells user to tap Retry', () => {
  const item = withState({ state: 'error', attempts: 5 });
  assert.equal(retryStatusText(item), 'Auto-retry stopped. Tap Retry.');
  assert.equal(needsManualRetry(item), true);
  assert.equal(retryStatusText(withState({ state: 'synced', attempts: 2 })), 'Uploaded');
});
