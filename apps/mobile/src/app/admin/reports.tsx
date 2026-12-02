import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Text } from '@/components/ui';
import { type ListingReport, openListingReports, resolveListingReport } from '@/lib/admin';
import { photoUrl } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function AdminReports() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const styles = useStyles();
  const [items, setItems] = useState<ListingReport[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    openListingReports().then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function decide(r: ListingReport, hide: boolean) {
    setBusy(r.id);
    try {
      await resolveListingReport(r.id, hide);
      // Hiding closes every open report on the same bouquet.
      setItems((all) => all?.filter((x) => (hide ? x.listing?.id !== r.listing?.id : x.id !== r.id)) ?? null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminShell title="Жалобы на букеты">
      <Text tone="muted" style={{ marginBottom: space.md }}>
        Apple требует реагировать на жалобы в течение суток.
      </Text>
      {items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : items.length === 0 ? (
        <Text tone="muted">Новых жалоб нет.</Text>
      ) : (
        <View style={{ gap: space.md }}>
          {items.map((r) => {
            const photo = r.listing?.photos.filter((p) => p.kind !== 'video').sort((a, b) => a.position - b.position)[0];
            return (
              <View key={r.id} style={[adminStyles.card, styles.row]}>
                {photo ? <Image source={{ uri: photoUrl(photo.storage_path) }} style={styles.photo} contentFit="cover" /> : null}
                <View style={{ flex: 1, gap: space.xs }}>
                  <Pressable onPress={() => r.listing && router.push({ pathname: '/listing/[id]', params: { id: r.listing.id } })}>
                    <Text variant="heading">{r.listing?.title ?? 'Букет удалён'}</Text>
                  </Pressable>
                  <Text>«{r.reason}»</Text>
                  <Text variant="caption" tone="faint">
                    {new Date(r.created_at).toLocaleString('ru-RU')} · статус букета: {r.listing?.status ?? '—'}
                  </Text>
                  <View style={adminStyles.row}>
                    <Button title="Скрыть букет" loading={busy === r.id} onPress={() => decide(r, true)} />
                    <Button title="Жалоба необоснованна" variant="secondary" onPress={() => decide(r, false)} />
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </AdminShell>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', gap: space.md },
  photo: { width: 96, height: 120, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
}));
