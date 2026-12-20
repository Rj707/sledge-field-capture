# Sledge Field Capture — offline-first prototype

A field worker with no signal captures a photo or a short voice note and never
loses it. Captures save on-device, survive an app kill/restart, show their sync
state, and upload automatically when connection returns. Failures retry with
backoff and can also be retried manually.

React Native + TypeScript (Expo). Runs on iOS and Android from one codebase.

## Run it (2 terminals)

**Node 22 is required** (Expo SDK 58 does not run on Node 20 — Metro crashes
with `URL.parse is not a function`). With nvm:

```bash
nvm install 22
nvm use 22
node -v            # must print v22.x
```

Run `nvm use 22` in **every** terminal you use for this project.

Terminal 1 — mock upload server (fails ~35% of uploads on purpose):
```bash
nvm use 22
npm install
npm run server
```

Terminal 2 — app:
```bash
nvm use 22
npx expo start --localhost
# then press i (iOS simulator) or a (Android emulator)
```

Use `--localhost` for the simulator: the default LAN address can fail to
connect from the simulator ("Could not connect to the server"). For a
physical phone with Expo Go, use plain `npm start` and scan the QR code
instead.

### Pointing the app at the server
Default upload URL is `http://localhost:8787/upload` — correct for the iOS
simulator. For other targets set `EXPO_PUBLIC_UPLOAD_URL` before `npm start`:
- Android emulator: `EXPO_PUBLIC_UPLOAD_URL=http://10.0.2.2:8787/upload npm start`
- Physical phone (Expo Go, same Wi-Fi): `EXPO_PUBLIC_UPLOAD_URL=http://<your-Mac-LAN-IP>:8787/upload npm start`

### Mock server knobs
- `FAIL_RATE=0 npm run server` — uploads always succeed
- `FAIL_RATE=1 npm run server` — uploads always fail (see error + retry states)
- `GET http://localhost:8787/uploads` — what the server has stored
- Uploads are idempotent on the capture id: a retry never duplicates.

## Try the offline flow
1. Turn on Airplane Mode. Add a photo and a voice note → both **Pending**.
2. Kill the app completely and reopen → both still there, still Pending.
3. Turn Airplane Mode off → they upload automatically: Pending → Syncing → Synced
   (some may hit the mock server's simulated failure → **Error** with
   "Auto-retrying… (attempt N of 5)"; after 5 attempts it shows
   "Auto-retry stopped. Tap Retry." with a **Retry** button).
4. **Clear all** (top right, only shown when the list is non-empty) deletes
   every capture file and the saved list from the device, after a confirm
   alert that warns if unsynced captures would be lost.

## Tests & checks
```bash
npm test           # 25 unit tests: queue, backoff, retry, persistence, recovery, file store, uploader, error messages, clear all, retry wording
npm run typecheck  # strict TypeScript
```

## Structure
- `App.tsx` — screen, network listener, offline banner (animated)
- `src/components/CaptureRow.tsx` — row UI, entry + syncing-pulse animations
- `src/captureService.ts` — photo pick / mock voice note; copies file into
  persistent document storage before queueing
- `src/syncEngine.ts` — offline queue engine (persist-before-notify, FIFO,
  one upload at a time, auto-upload on reconnect, scheduled retries)
- `src/queue.ts` — pure state/backoff/recovery logic (fully unit-tested)
- `src/storage.ts` — file-based metadata persistence behind a small interface
  (pure, unit-tested with a fake filesystem; no AsyncStorage native module)
- `src/fileSystemStore.ts` — wires the store to expo-file-system's document directory
- `src/uploader.ts` — upload logic: multipart fields + idempotency key (pure, unit-tested)
- `src/errorMessages.ts` — maps raw native upload errors (e.g. iOS
  NSURLError dumps when the server is stopped) to one short human message
  for the row UI
- `src/fileSystemUploader.ts` — wires it to expo-file-system's native `uploadAsync`
  multipart (fetch/FormData file parts are unsupported in this Expo Go build)
- `server/mock-server.mjs` — zero-dependency mock endpoint with failure rate

## Honest scope
Voice recording is mocked (a real persistent file is created and synced;
swapping in real recording only changes `captureVoiceNoteMock`). Photo capture
uses the image picker. No auth, no real backend, no background-upload OS task —
sync runs while the app is open/foregrounded. See WRITEUP.md.
