import type { CaptureItem, CaptureKind } from './types';
export const MAX_AUTO_ATTEMPTS = 5;
export function makeId(now = Date.now(), rand = Math.random()): string {
  return `cap-${now.toString(36)}-${Math.floor(rand * 1e9).toString(36)}`;
}
export function createCapture(kind: CaptureKind, fileUri: string, fileName: string, now = Date.now()): CaptureItem {
  return { id: makeId(now), kind, fileUri, fileName, createdAt: now, state: 'pending', attempts: 0 };
}
/** Exponential backoff with cap: 2s,4s,8s,16s,30s... Short for demo; raise base in production. */
export function backoffMs(attempt: number): number {
  return Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt - 1));
}
export function markSyncing(item: CaptureItem): CaptureItem {
  return { ...item, state: 'syncing', attempts: item.attempts + 1, lastError: undefined, nextRetryAt: undefined };
}
export function markSynced(item: CaptureItem, now = Date.now()): CaptureItem {
  return { ...item, state: 'synced', syncedAt: now, lastError: undefined, nextRetryAt: undefined };
}
export function markError(item: CaptureItem, message: string, now = Date.now()): CaptureItem {
  const exhausted = item.attempts >= MAX_AUTO_ATTEMPTS;
  return { ...item, state: 'error', lastError: message,
    nextRetryAt: exhausted ? undefined : now + backoffMs(item.attempts) };
}
/** Manual retry always allowed, even after auto-retry budget is exhausted. */
export function markPendingForRetry(item: CaptureItem): CaptureItem {
  return { ...item, state: 'pending', attempts: 0, lastError: undefined, nextRetryAt: undefined };
}
export function isDue(item: CaptureItem, now = Date.now()): boolean {
  if (item.state === 'pending') return true;
  if (item.state === 'error') return item.nextRetryAt !== undefined && item.nextRetryAt <= now;
  return false;
}
/** Crash/kill recovery: an item left 'syncing' was never confirmed; requeue it.
 *  Safe because upload is idempotent on capture id (server dedupes). */
export function recoverOnLaunch(items: CaptureItem[]): CaptureItem[] {
  return items.map(i => i.state === 'syncing' ? { ...i, state: 'pending' as const } : i);
}
export function sortForSync(items: CaptureItem[]): CaptureItem[] {
  return [...items].sort((a, b) => a.createdAt - b.createdAt); // FIFO: oldest first
}
