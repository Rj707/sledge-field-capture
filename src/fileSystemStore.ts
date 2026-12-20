import * as FileSystem from 'expo-file-system/legacy';
import { createFileStore, type CaptureStore } from './storage';

/** Production store: capture metadata JSON in the app document directory. */
export const fileSystemStore: CaptureStore = createFileStore(FileSystem);
