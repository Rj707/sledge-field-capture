# Device support checks

Verified on the build machine (Linux): strict typecheck, 14 unit tests,
mock-server behaviour (success / forced failure / idempotent duplicate), and
Metro bundles for **both iOS and Android** (`expo export`).

Needs a real device/simulator to confirm (Mac): the items below.
- Offline: Airplane Mode capture → Pending + offline banner (NetInfo listener).
- Restart persistence: kill + reopen → captures and states restored
  (JSON metadata file + capture files in document directory).
- Network return: Airplane Mode off → auto-upload without tapping anything.
- Permissions: photo-library prompt on first Add Photo; denying shows a clear
  message and queues nothing. (iOS string set in app.json; Android runtime
  permission handled by expo-image-picker.)
- Image picker: picked photo copied out of cache into persistent storage.
- Voice note: mocked recording file created + synced (per brief).
- Android emulator reaches the mock server via 10.0.2.2; iOS simulator via
  localhost; physical phone via Mac LAN IP (see README).
- Animations: row entry fade/slide, syncing badge pulse, offline banner
  slide, list layout animation (enabled experimentally on Android).
