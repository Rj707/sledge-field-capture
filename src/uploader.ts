import { friendlyUploadError } from './errorMessages';
import type { CaptureItem } from './types';

export type Uploader = (item: CaptureItem) => Promise<void>;

export const UPLOAD_URL = process.env.EXPO_PUBLIC_UPLOAD_URL ?? 'http://localhost:8787/upload';

/**
 * Multipart upload via expo-file-system's native `uploadAsync`, NOT
 * fetch + FormData: the React Native `{ uri, name, type }` FormData file
 * shape throws "Unsupported FormDataPart implementation" in this Expo Go /
 * React Native build, so every sync failed even though captures saved fine.
 * uploadAsync builds the multipart body on the native side, which is the
 * supported path in Expo Go.
 *
 * This module stays free of native imports so it is unit-testable in plain
 * Node; the Expo wiring lives in fileSystemUploader.ts (same pattern as
 * storage.ts / fileSystemStore.ts).
 */
export interface MultipartUploadOptions {
  fieldName: string;
  mimeType: string;
  parameters: Record<string, string>;
  headers: Record<string, string>;
}
export interface MultipartUploadResult {
  status: number;
  body?: string;
}
/** Minimal native-upload surface the uploader needs (injectable for tests). */
export type MultipartUploadFn = (
  url: string,
  fileUri: string,
  options: MultipartUploadOptions,
) => Promise<MultipartUploadResult>;

export function createUploader(uploadFn: MultipartUploadFn, url = UPLOAD_URL): Uploader {
  return async (item) => {
    // Idempotency-Key = capture id, so a retry after a lost response does
    // not create a duplicate on the server.
    let res: MultipartUploadResult;
    try {
      res = await uploadFn(url, item.fileUri, {
        fieldName: 'file',
        mimeType: item.kind === 'photo' ? 'image/jpeg' : 'audio/m4a',
        parameters: {
          id: item.id,
          kind: item.kind,
          createdAt: String(item.createdAt),
          fileName: item.fileName,
        },
        headers: { 'Idempotency-Key': item.id },
      });
    } catch (e) {
      // Native rejections can be a huge NSURLError dump (e.g. server
      // stopped); only a short human message may reach storage/UI.
      throw new Error(friendlyUploadError(e));
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Upload failed (HTTP ${res.status}) — will retry`);
    }
  };
}
