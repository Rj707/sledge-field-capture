import React, { useEffect, useRef } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { friendlyUploadError } from '../errorMessages';
import { needsManualRetry, retryStatusText } from '../retryWording';
import type { CaptureItem, SyncState } from '../types';

const BADGE: Record<SyncState, { label: string; bg: string; fg: string }> = {
  pending: { label: 'Pending', bg: '#FEF3C7', fg: '#92400E' },
  syncing: { label: 'Syncing…', bg: '#DBEAFE', fg: '#1E40AF' },
  synced:  { label: 'Synced ✓', bg: '#D1FAE5', fg: '#065F46' },
  error:   { label: 'Error', bg: '#FEE2E2', fg: '#991B1B' },
};
export function CaptureRow({ item, onRetry }: { item: CaptureItem; onRetry: (id: string) => void }) {
  // Entry animation: fade + slide up when a capture first appears.
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [enter]);
  // Pulse while syncing so a worker glancing at the phone sees live progress.
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (item.state !== 'syncing') { pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.45, duration: 550, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 550, useNativeDriver: true }),
    ]));
    loop.start(); return () => loop.stop();
  }, [item.state, pulse]);
  const badge = BADGE[item.state];
  return (
    <Animated.View style={[styles.row, { opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {item.kind === 'photo'
        ? <Image source={{ uri: item.fileUri }} style={styles.thumb} />
        : <View style={[styles.thumb, styles.voiceThumb]}><Text style={styles.voiceIcon}>🎙</Text></View>}
      <View style={styles.meta}>
        <Text style={styles.name} numberOfLines={1}>{item.fileName}</Text>
        <Text style={styles.sub}>{new Date(item.createdAt).toLocaleTimeString()} · {retryStatusText(item)}</Text>
        {item.state === 'error' && item.lastError
          ? <Text style={styles.err} numberOfLines={2} ellipsizeMode="tail">
              {friendlyUploadError(item.lastError).replace(' — will retry', '')}
            </Text> : null}
      </View>
      <View style={styles.right}>
        <Animated.View style={[styles.badge, { backgroundColor: badge.bg, opacity: pulse }]}>
          <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
        </Animated.View>
        {needsManualRetry(item)
          ? <Pressable onPress={() => onRetry(item.id)} style={styles.retry}>
              <Text style={styles.retryText}>Retry</Text></Pressable> : null}
      </View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, padding: 12, backgroundColor: '#fff', borderRadius: 14,
    marginHorizontal: 16, marginTop: 10, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: '#E5E7EB' },
  voiceThumb: { alignItems: 'center', justifyContent: 'center' },
  voiceIcon: { fontSize: 24 },
  meta: { flex: 1, justifyContent: 'center' },
  name: { fontWeight: '600', fontSize: 15 },
  sub: { color: '#6B7280', fontSize: 12, marginTop: 2 },
  err: { color: '#991B1B', fontSize: 12, marginTop: 2 },
  right: { alignItems: 'flex-end', justifyContent: 'center', gap: 6 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  retry: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#111827' },
  retryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
