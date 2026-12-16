import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { OfficeCard, OfficeHeading, OfficeMetric, OfficeMetrics, OfficePage, OfficeTitle, useOfficeStyles } from '@/components/office/kit';
import { Chip, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useSellerMode } from '@/lib/seller-mode';
import { type SellerStats, mySellerStats } from '@/lib/selling';
import { space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

const PERIODS = [7, 30, 90] as const;

/** «Статистика»: views, feed impressions, hearts and orders for a period, plus the top bouquets. */
export default function PartnerStatsScreen() {
  const office = useOfficeStyles();
  const styles = useStyles();
  const { seller } = useSellerMode();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [stats, setStats] = useState<SellerStats | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      mySellerStats(days).then(setStats).catch(() => setStats(null));
    }, [seller, days]),
  );

  const t = stats?.totals;
  const top = (stats?.listings ?? []).filter((l) => l.views || l.impressions || l.favorites).sort((a, b) => b.views - a.views).slice(0, 8);
  const daily = (stats?.daily ?? []).slice(-days);
  const maxDay = Math.max(1, ...daily.map((d) => d.views));

  return (
    <OfficePage>
      <OfficeTitle
        title="Статистика"
        right={
          <View style={styles.periods}>
            {PERIODS.map((p) => (
              <Chip key={p} label={`${p} дней`} selected={days === p} onPress={() => setDays(p)} />
            ))}
          </View>
        }
      />
      {stats === undefined ? null : !t ? (
        <Text tone="muted">Статистика пока недоступна. Попробуйте позже.</Text>
      ) : (
        <>
          <OfficeMetrics>
            <OfficeMetric icon="eye-outline" label="Просмотры букетов" value={t.views} hint={`${t.viewers.toLocaleString('ru-RU')} чел.`} />
            <OfficeMetric icon="albums-outline" label="Показы в ленте" value={t.impressions} />
            <OfficeMetric icon="heart-outline" label="В вишлистах" value={t.favorites} />
            <OfficeMetric icon="bag-handle-outline" label="Заказы" value={t.orders} hint={t.revenue_minor ? formatMoney(t.revenue_minor) : undefined} onPress={() => router.navigate('/partner/orders')} />
          </OfficeMetrics>
          <OfficeCard>
            <Text tone="muted">Просмотры по дням</Text>
            <View style={styles.chart}>
              {daily.map((d) => (
                <View key={d.day} style={styles.barSlot} accessibilityLabel={`${d.day}: ${d.views}`}>
                  <View style={[styles.bar, { height: `${Math.max(3, (d.views / maxDay) * 100)}%` }, !d.views && styles.barEmpty]} />
                </View>
              ))}
            </View>
          </OfficeCard>
          {top.length ? (
            <>
              <OfficeHeading title="Популярные букеты" />
              <View style={styles.list}>
                {top.map((l) => (
                  <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/listing/[id]', params: { id: l.id } })} style={office.row}>
                    <Text numberOfLines={1} style={office.rowText}>{l.title}</Text>
                    <Text variant="caption" tone="muted">{l.views} просм. · {l.favorites} ♥</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </>
      )}
    </OfficePage>
  );
}

const useStyles = makeStyles((colors) => ({
  periods: { flexDirection: 'row', gap: space.sm },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 160, gap: 3 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { backgroundColor: colors.accent, borderRadius: 3 },
  barEmpty: { backgroundColor: colors.border },
  list: { gap: space.sm },
}));
