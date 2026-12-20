import * as FileSystem from 'expo-file-system/legacy';
import { createUploader, type Uploader } from './uploader';

/**
 * Production uploader: expo-file-system native multipart upload.
 * FOREGROUND session so the promise resolves/rejects promptly with the real
 * HTTP status (the sync engine's retry/backoff depends on seeing failures);
 * a background session would keep retrying natively and hide them.
 */
export const fileSystemUploader: Uploader = createUploader((url, fileUri, options) =>
  FileSystem.uploadAsync(url, fileUri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    fieldName: options.fieldName,
    mimeType: options.mimeType,
    parameters: options.parameters,
    headers: options.headers,
  }),
);
