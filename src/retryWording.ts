import { MAX_AUTO_ATTEMPTS } from './queue';
import type { CaptureItem } from './types';

/**
 * Plain wording for the capture row, so the worker always knows whether
 * the app is still trying by itself or whether they must tap Retry.
 * Pure so the exact strings are unit-tested.
 */
export function retryStatusText(item: CaptureItem): string {
  switch (item.state) {
    case 'pending':
      return 'Waiting to upload';
    case 'syncing':
      return item.attempts <= 1
        ? `Uploading… (attempt 1 of ${MAX_AUTO_ATTEMPTS})`
        : `Auto-retrying… (attempt ${item.attempts} of ${MAX_AUTO_ATTEMPTS})`;
    case 'error':
      return item.attempts >= MAX_AUTO_ATTEMPTS
        ? 'Auto-retry stopped. Tap Retry.'
        : `Auto-retrying… (attempt ${item.attempts + 1} of ${MAX_AUTO_ATTEMPTS})`;
    case 'synced':
      return 'Uploaded';
  }
}

/** Manual Retry is only needed once the automatic attempts are used up. */
export function needsManualRetry(item: CaptureItem): boolean {
  return item.state === 'error' && item.attempts >= MAX_AUTO_ATTEMPTS;
}
