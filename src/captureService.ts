import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { createCapture } from './queue';
import type { CaptureItem } from './types';

/**
 * Capture creation. Key rule: the file is copied into the app's document
 * directory (persistent storage) BEFORE the item is queued. Picker URIs live
 * in cache and can be purged by the OS - a queued item pointing at cache
 * would be a lost capture. Document directory survives app kill/restart and
 * is only removed on uninstall.
 */
const CAPTURE_DIR = `${FileSystem.documentDirectory}captures/`;
async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(CAPTURE_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(CAPTURE_DIR, { intermediates: true });
}
export async function capturePhoto(): Promise<CaptureItem | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Photo permission denied. Enable it in Settings to add a photo.');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], quality: 0.8, allowsEditing: false });
  if (result.canceled || !result.assets[0]) return null;
  await ensureDir();
  const stamp = Date.now();
  const fileName = `photo-${stamp}.jpg`;
  const dest = CAPTURE_DIR + fileName;
  await FileSystem.copyAsync({ from: result.assets[0].uri, to: dest });
  return createCapture('photo', dest, fileName, stamp);
}
/**
 * Voice note: mocked recording for the prototype (per brief, emulator-safe).
 * Creates a real persistent file so the whole offline/sync path is genuine;
 * swapping in expo-audio recording later only changes this function.
 */
export async function captureVoiceNoteMock(): Promise<CaptureItem> {
  await ensureDir();
  const stamp = Date.now();
  const fileName = `voice-${stamp}.m4a`;
  const dest = CAPTURE_DIR + fileName;
  await FileSystem.writeAsStringAsync(dest,
    `MOCK VOICE NOTE recorded ${new Date(stamp).toISOString()} (simulated audio payload)`);
  return createCapture('voice', dest, fileName, stamp);
}

/**
 * Delete the on-device files for the given captures (Clear all). Idempotent:
 * an already-missing file is not an error. Every file is attempted even if
 * one deletion fails; failures are reported together at the end.
 */
export async function deleteCaptureFiles(items: CaptureItem[]): Promise<void> {
  const results = await Promise.allSettled(
    items.map(i => FileSystem.deleteAsync(i.fileUri, { idempotent: true })));
  const failed = results.filter(r => r.status === 'rejected').length;
  if (failed > 0) {
    throw new Error(`Cleared the list, but ${failed} file(s) could not be deleted from the device.`);
  }
}
