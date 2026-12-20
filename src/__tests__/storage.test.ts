import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCapture } from '../queue';
import { createFileStore, type MetadataFileSystem } from '../storage';

/** In-memory fake of the expo-file-system surface the store uses. */
function fakeFs(): MetadataFileSystem & { files: Map<string, string> } {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  return {
    files,
    documentDirectory: 'file:///docs/',
    async getInfoAsync(uri) { return { exists: files.has(uri) || dirs.has(uri) }; },
    async makeDirectoryAsync(uri) { dirs.add(uri); },
    async readAsStringAsync(uri) {
      const contents = files.get(uri);
      if (contents === undefined) throw new Error(`No such file: ${uri}`);
      return contents;
    },
    async writeAsStringAsync(uri, contents) { files.set(uri, contents); },
    async deleteAsync(uri, { idempotent }) {
      if (!files.delete(uri) && !idempotent) throw new Error(`No such file: ${uri}`);
    },
    async moveAsync({ from, to }) {
      const contents = files.get(from);
      if (contents === undefined) throw new Error(`No such file: ${from}`);
      files.set(to, contents);
      files.delete(from);
    },
  };
}

test('file store: save then load round-trips captures (restart persistence)', async () => {
  const fs = fakeFs();
  const items = [
    createCapture('photo', 'file:///docs/captures/a.jpg', 'a.jpg', 1),
    { ...createCapture('voice', 'file:///docs/captures/b.m4a', 'b.m4a', 2), state: 'error' as const },
  ];
  await createFileStore(fs).save(items);
  // A fresh store over the same filesystem = app restart.
  assert.deepEqual(await createFileStore(fs).load(), items);
  assert.equal(fs.files.has('file:///docs/sledge/captures.json'), true);
  assert.equal(fs.files.has('file:///docs/sledge/captures.json.tmp'), false);
});

test('file store: missing or corrupt metadata loads as empty, never crashes', async () => {
  const fs = fakeFs();
  assert.deepEqual(await createFileStore(fs).load(), []);
  fs.files.set('file:///docs/sledge/captures.json', '{not json');
  assert.deepEqual(await createFileStore(fs).load(), []);
  fs.files.set('file:///docs/sledge/captures.json', '{"not":"an array"}');
  assert.deepEqual(await createFileStore(fs).load(), []);
});

test('file store: later save overwrites earlier state', async () => {
  const fs = fakeFs();
  const store = createFileStore(fs);
  const item = createCapture('photo', 'f', 'a.jpg', 1);
  await store.save([item]);
  await store.save([{ ...item, state: 'synced', syncedAt: 99 }]);
  const loaded = await store.load();
  assert.equal(loaded[0].state, 'synced');
  assert.equal(loaded[0].syncedAt, 99);
});

test('file store: clear removes the metadata file entirely', async () => {
  const fs = fakeFs();
  const store = createFileStore(fs);
  await store.save([createCapture('photo', 'f', 'a.jpg', 1)]);
  assert.equal(fs.files.has('file:///docs/sledge/captures.json'), true);
  await store.clear?.();
  assert.equal(fs.files.has('file:///docs/sledge/captures.json'), false);
  assert.deepEqual(await store.load(), []); // restart after Clear all: empty
  await store.clear?.(); // idempotent: clearing twice does not throw
});
