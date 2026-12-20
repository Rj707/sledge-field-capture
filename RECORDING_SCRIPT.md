# Screen recording script (1–2 minutes)

Before recording: start the mock server (`npm run server`) and the app.
Optional: `FAIL_RATE=0.5 npm run server` makes an error/retry more likely on camera.

1. **(0:00) Say:** "This is the offline field-capture prototype. A worker with
   no signal captures work, and nothing is lost."
2. **Turn on Airplane Mode** (show it). App shows the offline banner.
3. **Add a photo** (pick any image) → appears as **Pending**.
4. **Add a voice note** → also **Pending**. Say: "Both saved on the device."
5. **Kill the app completely** (swipe it away), reopen it → both captures are
   still there, still Pending. Say: "Restart loses nothing."
6. **Turn Airplane Mode off** → watch Pending → Syncing → **Synced** automatically.
7. If one shows **Error** (simulated server failure): point at the error text,
   tap **Retry**, watch it sync. Say: "Failures are visible and retryable —
   automatically with backoff, or manually."
8. **Close:** "Offline capture, persistent queue, auto-sync on reconnect,
   idempotent uploads so retries never duplicate. Tests cover the queue,
   retry, and restart-recovery logic."
