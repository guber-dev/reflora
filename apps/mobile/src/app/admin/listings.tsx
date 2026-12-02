import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Input, Text } from '@/components/ui';
import { moderate, type PendingListing, pendingListings } from '@/lib/admin';
import { formatMoney } from '@/lib/format';
import { photoUrl, videoUrl } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function AdminListings() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const styles = useStyles();
  const [items, setItems] = useState<PendingListing[] | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    pendingListings().then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function decide(id: string, approve: boolean) {
    setBusy(id);
    try {
      await moderate(id, approve, approve ? undefined : reason[id] || 'Не подходит под правила площадки');
      setItems((all) => all?.filter((x) => x.id !== id) ?? null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminShell title="Модерация букетов">
      {items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : items.length === 0 ? (
        <Text tone="muted">Новых объявлений нет.</Text>
      ) : (
        <View style={{ gap: space.md }}>
          {items.map((l) => (
            <View key={l.id} style={adminStyles.card}>
              <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
                {l.photos.filter((p) => p.kind !== 'video').sort((a, b) => a.position - b.position).map((p) => (
                  <Image key={p.storage_path} source={{ uri: photoUrl(p.storage_path) }} style={styles.photo} contentFit="cover" />
                ))}
                {l.photos.filter((p) => p.kind === 'video').map((p) => (
                  <Pressable key={p.storage_path} onPress={() => Linking.openURL(videoUrl(p.storage_path))} style={[styles.photo, styles.video]}>
                    <Text variant="label">▶ Видео</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text variant="heading">{l.title} · {formatMoney(l.price_minor)}</Text>
              {l.composition ? <Text tone="muted">{l.composition}</Text> : null}
              {l.description ? <Text tone="muted">{l.description}</Text> : null}
              <Text variant="caption" tone="faint">
                {l.seller?.name} ({l.seller?.type === 'shop' ? 'магазин' : 'частное лицо'}) · {new Date(l.created_at).toLocaleString('ru-RU')}
              </Text>
              <View style={adminStyles.row}>
                <Button title="Опубликовать" loading={busy === l.id} onPress={() => decide(l.id, true)} />
                <View style={{ flex: 1, minWidth: 220 }}>
                  <Input value={reason[l.id] ?? ''} onChangeText={(t) => setReason((r) => ({ ...r, [l.id]: t }))} placeholder="Причина отказа (увидит продавец)" />
                </View>
                <Button title="Отклонить" variant="secondary" onPress={() => decide(l.id, false)} />
              </View>
            </View>
          ))}
        </View>
      )}
    </AdminShell>
  );
}

const useStyles = makeStyles((colors) => ({
  photo: { width: 140, height: 175, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  video: { alignItems: 'center', justifyContent: 'center' },
}));
