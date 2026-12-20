import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyUploadError } from '../errorMessages';
import { createCapture } from '../queue';
import {
  createUploader,
  type MultipartUploadFn,
  type MultipartUploadOptions,
} from '../uploader';

test('upload sends file uri + multipart fields + idempotency key (no FormData)', async () => {
  const calls: { url: string; fileUri: string; options: MultipartUploadOptions }[] = [];
  const fake: MultipartUploadFn = async (url, fileUri, options) => {
    calls.push({ url, fileUri, options });
    return { status: 201, body: '{"ok":true}' };
  };
  const item = createCapture('voice', 'file:///docs/captures/voice-1.m4a', 'voice-1.m4a', 123);
  await createUploader(fake, 'http://localhost:8787/upload')(item);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://localhost:8787/upload');
  assert.equal(calls[0].fileUri, 'file:///docs/captures/voice-1.m4a');
  assert.equal(calls[0].options.fieldName, 'file');
  assert.equal(calls[0].options.mimeType, 'audio/m4a');
  assert.equal(calls[0].options.headers['Idempotency-Key'], item.id);
  assert.deepEqual(calls[0].options.parameters, {
    id: item.id, kind: 'voice', createdAt: '123', fileName: 'voice-1.m4a',
  });
});

test('photo uploads use image/jpeg; duplicate-confirm 200 also succeeds', async () => {
  let mime = '';
  const fake: MultipartUploadFn = async (_url, _uri, options) => {
    mime = options.mimeType;
    return { status: 200, body: '{"ok":true,"duplicate":true}' };
  };
  const item = createCapture('photo', 'file:///docs/captures/a.jpg', 'a.jpg', 1);
  await createUploader(fake)(item); // must not throw: retry of stored capture
  assert.equal(mime, 'image/jpeg');
});

test('non-2xx throws with HTTP status so engine marks error + retries', async () => {
  const fake: MultipartUploadFn = async () => ({ status: 500, body: '{"ok":false}' });
  const item = createCapture('voice', 'file:///docs/captures/v.m4a', 'v.m4a', 1);
  await assert.rejects(createUploader(fake)(item), {
    message: 'Upload failed (HTTP 500) — will retry',
  });
});

test('stopped server: huge iOS NSURLError dump maps to one short message', async () => {
  const dump = "Unable to upload the file: 'Error Domain=NSURLErrorDomain "
    + 'Code=-1004 "Could not connect to the server." '
    + 'UserInfo={_kCFStreamErrorCodeKey=61, NSUnderlyingError=0x600000c39d10 '
    + '{Error Domain=kCFErrorDomainCFNetwork Code=-1004 "(null)" '
    + 'UserInfo={_NSURLErrorNWPathKey=satisfied (Path is satisfied, '
    + 'interface: en0[802.11]), _kCFStreamErrorCodeKey=61}}, '
    + 'NSErrorFailingURLStringKey=http://localhost:8787/upload}\'';
  const fake: MultipartUploadFn = async () => { throw new Error(dump); };
  const item = createCapture('photo', 'file:///docs/captures/a.jpg', 'a.jpg', 1);
  await assert.rejects(createUploader(fake)(item), {
    message: 'Server not reachable — will retry',
  });
  // Same mapping for an error persisted by an older build / shown in the UI.
  assert.equal(friendlyUploadError(dump), 'Server not reachable — will retry');
});

test('error mapping: timeout, HTTP-in-message, unknown dump, idempotent', () => {
  assert.equal(
    friendlyUploadError(new Error('Error Domain=NSURLErrorDomain Code=-1001 "The request timed out."')),
    'Upload timed out — will retry');
  assert.equal(friendlyUploadError('Upload failed (HTTP 503)'),
    'Upload failed (HTTP 503) — will retry');
  assert.equal(friendlyUploadError(new Error('x'.repeat(2000))),
    'Upload failed — will retry');
  assert.equal(friendlyUploadError(undefined), 'Upload failed — will retry');
  assert.equal(friendlyUploadError('Server not reachable — will retry'),
    'Server not reachable — will retry');
});
