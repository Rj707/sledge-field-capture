export type CaptureKind = 'photo' | 'voice';
export type SyncState = 'pending' | 'syncing' | 'synced' | 'error';
export interface CaptureItem {
  id: string; kind: CaptureKind; fileUri: string; fileName: string;
  createdAt: number; state: SyncState; attempts: number;
  lastError?: string; nextRetryAt?: number; syncedAt?: number;
}
