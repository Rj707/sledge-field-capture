import NetInfo from '@react-native-community/netinfo';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, FlatList, LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import { CaptureRow } from './src/components/CaptureRow';
import { capturePhoto, captureVoiceNoteMock, deleteCaptureFiles } from './src/captureService';
import { fileSystemStore } from './src/fileSystemStore';
import { SyncEngine } from './src/syncEngine';
import type { CaptureItem } from './src/types';
import { fileSystemUploader } from './src/fileSystemUploader';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
export default function App() {
  const engine = useMemo(() => new SyncEngine(fileSystemStore, fileSystemUploader, Date.now, deleteCaptureFiles), []);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [online, setOnline] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const banner = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    const unsubItems = engine.subscribe(next => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      if (mounted) setItems(next);
    });
    void engine.init();
    // Network state: initial fetch + live changes. When connectivity returns,
    // the engine auto-uploads everything pending (no user action needed).
    NetInfo.fetch().then(s => { const on = !!s.isConnected; setOnline(on); engine.setOnline(on); });
    const unsubNet = NetInfo.addEventListener(s => {
      const on = !!s.isConnected; setOnline(on); engine.setOnline(on);
    });
    return () => { mounted = false; unsubItems(); unsubNet(); };
  }, [engine]);

  useEffect(() => { // animate offline banner in/out
    Animated.timing(banner, { toValue: online === false ? 1 : 0, duration: 250, useNativeDriver: false }).start();
  }, [online, banner]);

  const guard = async (fn: () => Promise<void>) => {
    try { setMessage(''); await fn(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Something went wrong'); }
  };
  const pendingCount = items.filter(i => i.state !== 'synced').length;
  const confirmClearAll = () => {
    const n = items.length;
    Alert.alert(
      'Clear all captures?',
      `This deletes ${n} capture${n === 1 ? '' : 's'} from this device` +
        (pendingCount ? `, including ${pendingCount} not yet synced. Unsynced captures will be lost.` : '.') +
        ' This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear all', style: 'destructive',
          onPress: () => void guard(() => engine.clearAll()) },
      ]);
  };
  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.title}>Field Capture</Text>
        {items.length > 0 ? (
          <Pressable onPress={confirmClearAll} hitSlop={8}
            accessibilityRole="button" accessibilityLabel="Clear all captures"
            style={({ pressed }) => [styles.clearButton, pressed && styles.clearButtonPressed]}>
            <Text style={styles.clearText}>Clear all</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.subtitle}>
        {online === null ? 'Checking connection…' : online ? 'Online' : 'Offline — captures are saved on this device'}
        {pendingCount ? ` · ${pendingCount} waiting to sync` : items.length ? ' · all synced' : ''}
      </Text>
      <Animated.View style={[styles.banner, { height: banner.interpolate({ inputRange: [0, 1], outputRange: [0, 36] }),
        opacity: banner }]}>
        <Text style={styles.bannerText}>📴 No signal. Keep working — nothing will be lost.</Text>
      </Animated.View>
      <View style={styles.actions}>
        <Pressable style={styles.primary} onPress={() => guard(async () => {
          const item = await capturePhoto(); if (item) await engine.add(item); })}>
          <Text style={styles.primaryText}>📷 Add photo</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={() => guard(async () => {
          await engine.add(await captureVoiceNoteMock()); })}>
          <Text style={styles.secondaryText}>🎙 Voice note (mock)</Text>
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <FlatList data={[...items].reverse()} keyExtractor={i => i.id}
        renderItem={({ item }) => <CaptureRow item={item} onRetry={id => void engine.retry(id)} />}
        ListEmptyComponent={<Text style={styles.empty}>No captures yet. Add a photo or voice note — even with no signal.</Text>}
        contentContainerStyle={{ paddingBottom: 32 }} />
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F9FAFB', paddingTop: 64 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: 16 },
  title: { fontSize: 28, fontWeight: '800' },
  clearButton: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
  clearButtonPressed: { backgroundColor: '#FEE2E2' },
  clearText: { color: '#B91C1C', fontWeight: '700', fontSize: 15 },
  subtitle: { color: '#4B5563', marginHorizontal: 16, marginTop: 4 },
  banner: { backgroundColor: '#FEF3C7', marginHorizontal: 16, marginTop: 12, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bannerText: { color: '#92400E', fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10, margin: 16 },
  primary: { flex: 1, backgroundColor: '#111827', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { flex: 1, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 14, alignItems: 'center',
    borderWidth: 1, borderColor: '#D1D5DB' },
  secondaryText: { color: '#111827', fontWeight: '700', fontSize: 16 },
  message: { color: '#991B1B', marginHorizontal: 16, marginBottom: 8 },
  empty: { color: '#6B7280', textAlign: 'center', marginTop: 48, marginHorizontal: 32 },
});
