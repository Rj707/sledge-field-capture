/**
 * Map raw upload failures to one short, human message for the capture row.
 *
 * Native upload errors can be enormous — on iOS, a stopped server rejects
 * with a multi-line NSURLErrorDomain dump (error codes, UserInfo, the full
 * failing URL...). Showing that verbatim blows up the row UI and tells the
 * worker nothing. The worker only needs: what happened, and that the
 * capture is safe and will be retried.
 *
 * Pure and dependency-free so it can be applied at every layer: the
 * uploader (new failures), the sync engine (anything an uploader throws),
 * and the row UI (errors persisted by older builds).
 */
export function friendlyUploadError(error: unknown): string {
  const raw = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : '';
  const text = raw.toLowerCase();

  // Already friendly (e.g. re-mapping a stored message): keep as-is.
  if (raw === 'Server not reachable — will retry'
    || raw === 'Upload timed out — will retry'
    || raw === 'Upload failed — will retry'
    || /^Upload failed \(HTTP \d{3}\) — will retry$/.test(raw)) {
    return raw;
  }

  // Server answered, but with a failure status.
  const http = raw.match(/HTTP\s*(\d{3})/i);
  if (http) return `Upload failed (HTTP ${http[1]}) — will retry`;

  // Timeout first: iOS timeout errors also mention NSURLErrorDomain.
  if (/timed?\s*out|timeout|code\s*=\s*-1001\b/.test(text)) {
    return 'Upload timed out — will retry';
  }

  // Server unreachable: stopped server, no signal, DNS, refused/reset
  // connections, and the iOS/Android native wordings for all of those.
  if (/could not connect|nsurlerrordomain|cfnetwork|unable to upload the file|network request failed|failed to fetch|econnrefused|econnreset|enotfound|eai_again|connection (was )?(refused|reset|lost)|server not reachable|no internet|offline|code\s*=\s*-(1004|1005|1009|1020)\b/.test(text)) {
    return 'Server not reachable — will retry';
  }

  // Anything else: never leak a raw native dump into the UI.
  return 'Upload failed — will retry';
}
