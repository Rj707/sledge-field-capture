# Approach & failure modes

## Core idea: capture first, sync later, lose nothing
The worker's job is to capture; the network is the app's problem. So capture
never waits for connectivity: the file is copied into the app's persistent
document directory first (picker/cache URIs can be purged by the OS), then a
metadata record is persisted, and only then does the UI show the item. If the
app is killed at any point after the worker sees "Pending", the capture is on
disk and will sync later.

## State machine
Every item is always in exactly one state: `pending → syncing → synced`, or
`syncing → error → (auto-retry | manual retry) → pending`. `synced` is set
only after the server confirms with 2xx — never optimistically. Every state
change is written to storage before the UI is notified, so what the worker
sees is always what a restart would recover.

## Sync engine choices
- **One upload at a time, oldest first.** Field connections are thin; parallel
  uploads starve each other, and FIFO keeps server order = capture order.
- **Auto-upload on reconnect** via NetInfo (initial fetch + change listener),
  plus a pump on every new capture and every manual retry.
- **Backoff:** 2s, 4s, 8s, 16s, 30s cap, max 5 auto attempts — short values so
  the demo shows recovery quickly; production would start higher with jitter.
  The row says "Auto-retrying… (attempt N of 5)" while the budget lasts;
  after it, the item stays in `error` saying "Auto-retry stopped. Tap Retry."
  with a visible Retry button; manual retry resets the budget.
- **Idempotent upload:** the capture id is sent as `Idempotency-Key`; the
  server dedupes. This makes every retry safe, including the nasty case where
  the server stored the file but the response was lost. The multipart body is
  built natively by expo-file-system's `uploadAsync` — the fetch/FormData
  `{ uri, name, type }` file shape throws "Unsupported FormDataPart
  implementation" in current Expo Go, which is exactly the kind of platform
  trap the on-device test caught.

## Failure modes handled
- **No signal at capture** → pending on device, banner tells the worker to keep working.
- **App killed while pending** → metadata + file persisted; restored on launch.
- **App killed mid-upload** → item found in `syncing` on launch is requeued to
  `pending` (safe: idempotent server). This is the case most prototypes lose.
- **Server 500 / flaky link** → `error` with a short human reason shown
  ("Upload failed (HTTP 500) — will retry", "Server not reachable — will
  retry"), auto-retry with backoff, manual Retry button. Raw native error
  dumps (iOS NSURLError text when the server is stopped) are mapped to those
  messages and never shown verbatim; the row also caps error text at 2 lines.
- **Connection drops mid-queue** → engine stops between items; remaining stay pending.
- **Photo permission denied** → clear in-app message, no crash, nothing queued.
- **Corrupt stored metadata** → loads as empty instead of crashing (files remain on disk).

## Known limits / next steps for production
- Real voice recording (expo-audio) + duration cap; camera capture, not just picker.
- Background sync via OS tasks (BGTaskScheduler / WorkManager) so uploads finish
  with the app closed; currently sync runs while the app is open.
- Chunked/resumable uploads for large files on weak links; checksum verification.
- SQLite instead of the JSON metadata file if item counts grow; file cleanup policy after
  confirmed sync (currently files are kept, which is the safe default).
- Auth, per-worker identity, and server-side conflict rules.
