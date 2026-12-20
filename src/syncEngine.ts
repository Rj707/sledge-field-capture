import { friendlyUploadError } from './errorMessages';
import { isDue, markError, markPendingForRetry, markSynced, markSyncing, recoverOnLaunch, sortForSync } from './queue';
import type { CaptureStore } from './storage';
import type { CaptureItem } from './types';
import type { Uploader } from './uploader';

type Listener = (items: CaptureItem[]) => void;
/**
 * Offline-first sync engine.
 * Invariants:
 *  - Every state change is persisted BEFORE listeners/UI are notified, so a
 *    kill at any moment loses nothing already shown to the worker.
 *  - Uploads run one at a time, oldest first (field links are thin; parallel
 *    uploads would starve each other and muddy retry order).
 *  - 'synced' is only set after the server confirms (2xx).
 */
export class SyncEngine {
  private items: CaptureItem[] = [];
  private listeners = new Set<Listener>();
  private online = false;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private store: CaptureStore, private upload: Uploader,
              private now: () => number = Date.now,
              private removeFiles: (items: CaptureItem[]) => Promise<void> = async () => {}) {}
  subscribe(fn: Listener): () => void { this.listeners.add(fn); fn(this.items); return () => this.listeners.delete(fn); }
  getItems(): CaptureItem[] { return this.items; }
  async init(): Promise<void> {
    // Sanitize stored errors too: older builds persisted raw native dumps.
    this.items = recoverOnLaunch(await this.store.load())
      .map(i => i.lastError ? { ...i, lastError: friendlyUploadError(i.lastError) } : i);
    await this.persist();
  }
  async add(item: CaptureItem): Promise<void> {
    this.items = sortForSync([...this.items, item]);
    await this.persist();
    void this.pump();
  }
  async retry(id: string): Promise<void> {
    this.items = this.items.map(i => i.id === id ? markPendingForRetry(i) : i);
    await this.persist();
    void this.pump();
  }
  /**
   * Clear all captures from this device: metadata first, then the files.
   * Metadata-first means a kill mid-clear can only leave orphan files on
   * disk, never a list pointing at deleted files (which would resurrect on
   * restart and fail every upload). Any scheduled auto-retry is cancelled,
   * and an upload already in flight simply finds its item gone when it
   * settles. The caller confirms with the user first - unsynced captures
   * cleared here are lost, by design.
   */
  async clearAll(): Promise<void> {
    const removed = this.items;
    this.items = [];
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    if (this.store.clear) await this.store.clear();
    else await this.store.save([]);
    this.notify();
    await this.removeFiles(removed);
  }
  setOnline(online: boolean): void {
    this.online = online;
    if (online) void this.pump(); // connection returned: auto-upload pending
  }
  private notify(): void {
    this.listeners.forEach(fn => fn([...this.items]));
  }
  private async persist(): Promise<void> {
    await this.store.save(this.items);
    this.notify();
  }
  private scheduleNextRetry(): void {
    if (this.timer) clearTimeout(this.timer);
    const next = this.items.filter(i => i.state === 'error' && i.nextRetryAt)
      .map(i => i.nextRetryAt as number).sort((a, b) => a - b)[0];
    if (next !== undefined) {
      this.timer = setTimeout(() => void this.pump(), Math.max(0, next - this.now()));
    }
  }
  async pump(): Promise<void> {
    if (this.running || !this.online) { this.scheduleNextRetry(); return; }
    this.running = true;
    try {
      for (;;) {
        const next = sortForSync(this.items).find(i => isDue(i, this.now()));
        if (!next || !this.online) break;
        this.items = this.items.map(i => i.id === next.id ? markSyncing(i) : i);
        await this.persist();
        const syncing = this.items.find(i => i.id === next.id) as CaptureItem;
        try {
          await this.upload(syncing);
          this.items = this.items.map(i => i.id === next.id ? markSynced(i, this.now()) : i);
        } catch (e) {
          const msg = friendlyUploadError(e);
          this.items = this.items.map(i => i.id === next.id ? markError(i, msg, this.now()) : i);
        }
        await this.persist();
      }
    } finally { this.running = false; this.scheduleNextRetry(); }
  }
}
