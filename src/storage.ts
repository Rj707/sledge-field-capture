import type { CaptureItem } from './types';

/**
 * Capture metadata persistence.
 *
 * File-based (expo-file-system, document directory) instead of AsyncStorage:
 * AsyncStorage's native module is not present in this Expo Go build, which
 * crashed storage on the iPad simulator ("Native module is null").
 * expo-file-system is already used for the capture files themselves, so
 * metadata and payloads now live side by side in persistent storage that
 * survives app kill/restart and is only removed on uninstall.
 *
 * The CaptureStore interface is unchanged, so SyncEngine and its tests do
 * not care which backend is underneath. This module stays free of native
 * imports so it is unit-testable in plain Node; the Expo wiring lives in
 * fileSystemStore.ts.
 */
export interface CaptureStore {
  load(): Promise<CaptureItem[]>;
  save(items: CaptureItem[]): Promise<void>;
  /** Remove the metadata file entirely (Clear all). Optional: engines fall
   *  back to save([]) for stores without it. */
  clear?(): Promise<void>;
}

/** Minimal filesystem surface the store needs (injectable for unit tests). */
export interface MetadataFileSystem {
  documentDirectory: string | null;
  getInfoAsync(uri: string): Promise<{ exists: boolean }>;
  makeDirectoryAsync(uri: string, options: { intermediates: boolean }): Promise<void>;
  readAsStringAsync(uri: string): Promise<string>;
  writeAsStringAsync(uri: string, contents: string): Promise<void>;
  deleteAsync(uri: string, options: { idempotent: boolean }): Promise<void>;
  moveAsync(options: { from: string; to: string }): Promise<void>;
}

const STORE_DIR = 'sledge/';
const STORE_FILE = 'captures.json';

export function createFileStore(fs: MetadataFileSystem): CaptureStore {
  const dir = () => (fs.documentDirectory ? fs.documentDirectory + STORE_DIR : null);
  const file = () => {
    const d = dir();
    return d ? d + STORE_FILE : null;
  };

  async function ensureDir(): Promise<string | null> {
    const d = dir();
    if (!d) return null;
    const info = await fs.getInfoAsync(d);
    if (!info.exists) await fs.makeDirectoryAsync(d, { intermediates: true });
    return d;
  }

  return {
    async load() {
      const path = file();
      if (!path) return [];
      const info = await fs.getInfoAsync(path);
      if (!info.exists) return [];
      try {
        const parsed: unknown = JSON.parse(await fs.readAsStringAsync(path));
        return Array.isArray(parsed) ? (parsed as CaptureItem[]) : [];
      } catch {
        return []; // corrupt metadata: start clean rather than crash; files remain on disk
      }
    },
    async save(items) {
      const d = await ensureDir();
      const path = file();
      if (!d || !path) throw new Error('No persistent document directory available');
      const contents = JSON.stringify(items);
      // Write to a temp file, then swap it into place, so a kill mid-write
      // cannot leave a half-written captures.json behind.
      const tmp = `${path}.tmp`;
      await fs.writeAsStringAsync(tmp, contents);
      try {
        await fs.deleteAsync(path, { idempotent: true });
        await fs.moveAsync({ from: tmp, to: path });
      } catch {
        // Swap unsupported/failed on this platform: fall back to direct write.
        await fs.writeAsStringAsync(path, contents);
        await fs.deleteAsync(tmp, { idempotent: true }).catch(() => undefined);
      }
    },
    async clear() {
      const path = file();
      if (!path) return;
      await fs.deleteAsync(path, { idempotent: true });
      await fs.deleteAsync(`${path}.tmp`, { idempotent: true });
    },
  };
}
