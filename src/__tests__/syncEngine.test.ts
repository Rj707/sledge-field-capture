import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCapture } from '../queue';
import { SyncEngine } from '../syncEngine';
import type { CaptureItem } from '../types';

function memoryStore(initial: CaptureItem[] = []) {
  let data = initial; const saves: CaptureItem[][] = [];
  return { saves, get data() { return data; },
    async load() { return data; },
    async save(items: CaptureItem[]) { data = items; saves.push(items); } };
}
const tick = () => new Promise(r => setTimeout(r, 10));

test('offline: captures queue as pending and persist, nothing uploads', async () => {
  const store = memoryStore(); let uploads = 0;
  const e = new SyncEngine(store, async () => { uploads++; });
  await e.init();
  await e.add(createCapture('photo', 'f', 'a.jpg', 1));
  await tick();
  assert.equal(uploads, 0);
  assert.equal(e.getItems()[0].state, 'pending');
  assert.equal(store.data[0].state, 'pending'); // persisted, survives restart
});
test('connection returns: pending auto-uploads to synced', async () => {
  const store = memoryStore(); const uploaded: string[] = [];
  const e = new SyncEngine(store, async i => { uploaded.push(i.fileName); });
  await e.init();
  await e.add(createCapture('photo', 'f', 'a.jpg', 1));
  await e.add(createCapture('voice', 'f', 'b.m4a', 2));
  e.setOnline(true); await tick(); await tick();
  assert.deepEqual(uploaded, ['a.jpg', 'b.m4a']); // FIFO
  assert.deepEqual(e.getItems().map(i => i.state), ['synced', 'synced']);
});
test('failed upload -> error state visible, manual retry succeeds', async () => {
  const store = memoryStore(); let fail = true;
  const e = new SyncEngine(store, async () => { if (fail) throw new Error('Upload failed (HTTP 500)'); });
  await e.init(); e.setOnline(true);
  const item = createCapture('photo', 'f', 'a.jpg', 1);
  await e.add(item); await tick(); await tick();
  assert.equal(e.getItems()[0].state, 'error');
  assert.match(e.getItems()[0].lastError ?? '', /500/);
  fail = false;
  await e.retry(item.id); await tick(); await tick();
  assert.equal(e.getItems()[0].state, 'synced');
});
test('restart: persisted pending + interrupted syncing both recover and sync', async () => {
  const store = memoryStore([
    { ...createCapture('photo','f','a.jpg',1), state:'pending' },
    { ...createCapture('photo','f','b.jpg',2), state:'syncing', attempts:1 },
  ]);
  const e = new SyncEngine(store, async () => {});
  await e.init();
  assert.deepEqual(e.getItems().map(i=>i.state), ['pending','pending']);
  e.setOnline(true); await tick(); await tick();
  assert.deepEqual(e.getItems().map(i=>i.state), ['synced','synced']);
});
test('every state change is persisted (syncing saved before upload resolves)', async () => {
  const store = memoryStore();
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  const e = new SyncEngine(store, async () => { await gate; });
  await e.init(); e.setOnline(true);
  await e.add(createCapture('photo', 'f', 'a.jpg', 1)); await tick();
  assert.equal(store.data[0].state, 'syncing'); // kill now -> recovered as pending
  release(); await tick(); await tick();
  assert.equal(store.data[0].state, 'synced');
});

test('clear all: items, persisted metadata and files removed, listeners notified', async () => {
  const store = memoryStore(); // no clear(): engine must fall back to save([])
  const deleted: string[] = [];
  const e = new SyncEngine(store, async () => {}, Date.now,
    async items => { deleted.push(...items.map(i => i.fileUri)); });
  await e.init();
  await e.add(createCapture('photo', 'file:///docs/captures/a.jpg', 'a.jpg', 1));
  await e.add(createCapture('voice', 'file:///docs/captures/b.m4a', 'b.m4a', 2));
  let lastSeen: CaptureItem[] = e.getItems();
  e.subscribe(items => { lastSeen = items; });
  await e.clearAll();
  assert.deepEqual(e.getItems(), []);
  assert.deepEqual(store.data, []); // metadata cleared: restart shows empty list
  assert.deepEqual(lastSeen, []);
  assert.deepEqual(deleted.sort(),
    ['file:///docs/captures/a.jpg', 'file:///docs/captures/b.m4a']);
  await e.clearAll(); // clearing an empty list is a harmless no-op
  assert.deepEqual(e.getItems(), []);
});
test('clear all: nothing uploads afterwards, even when connection returns', async () => {
  const store = memoryStore(); let uploads = 0;
  const e = new SyncEngine(store, async () => { uploads++; throw new Error('Upload failed (HTTP 500)'); });
  await e.init(); e.setOnline(true);
  await e.add(createCapture('photo', 'f', 'a.jpg', 1)); await tick(); await tick();
  assert.equal(e.getItems()[0].state, 'error'); // auto-retry scheduled
  await e.clearAll();
  const before = uploads;
  e.setOnline(false); e.setOnline(true); await e.pump(); await tick();
  assert.equal(uploads, before); // scheduled retry was cancelled with the list
  assert.deepEqual(e.getItems(), []);
});
