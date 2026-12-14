import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Chip, Screen, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { myPaymentDetails } from '@/lib/payments';
import { type OrderStatus, statusLabel } from '@/lib/orders';
import { useSellerMode } from '@/lib/seller-mode';
import { type Sale, type SellerStats, mySales, mySellerStats } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const PERIODS = [7, 30, 90] as const;
const active = ['awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup'];
const deliveryLabel: Record<string, string> = { pickup: 'Самовывоз', delivery_recipient: 'Доставка', delivery_buyer: 'Доставка', delivery_gift: 'Доставка (подарок)' };

/** Seller's orders: what was bought, when and in which state. */
export default function SalesScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { seller } = useSellerMode();
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [hasPayment, setHasPayment] = useState(true);
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [stats, setStats] = useState<SellerStats | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      mySales().then(setSales).catch(() => setSales([]));
      myPaymentDetails(seller.id).then((d) => setHasPayment(d.length > 0)).catch(() => {});
    }, [seller]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      mySellerStats(days).then(setStats).catch(() => setStats(null));
    }, [seller, days]),
  );

  if (seller === null) {
    return (
      <Screen>
        <Text variant="title">Продажи и аналитика</Text>
        <EmptyState icon="storefront" title="Зарегистрируйте магазин" text="Здесь будут заказы на ваши букеты." action={{ title: 'Зарегистрировать магазин', href: '/partner' }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" style={styles.title}>Продажи и аналитика</Text>
      {!hasPayment ? (
        <Pressable onPress={() => router.push('/shop/payment')} style={styles.warn}>
          <Text variant="heading" style={{ color: colors.accentText }}>Добавьте QR для оплаты</Text>
          <Text variant="caption" style={{ color: colors.accentText }}>Без него покупатели не смогут оформить заказ. Деньги приходят сразу вам.</Text>
        </Pressable>
      ) : null}
      {sales === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={<Analytics stats={stats} days={days} onDays={setDays} />}
          ListEmptyComponent={<EmptyState icon="bag-handle" title="Пока нет заказов" text="Когда покупатель оформит заказ на ваш букет, он появится здесь." />}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => router.push({ pathname: '/sale/[id]', params: { id: item.id } })}>
              <View style={styles.rowText}>
                <Text variant="heading" numberOfLines={1}>{item.listing_title}</Text>
                <Text variant="caption" tone="muted">
                  №{item.number} · {new Date(item.created_at).toLocaleDateString('ru-RU')} · {deliveryLabel[item.delivery_type] ?? ''}
                </Text>
              </View>
              <View style={styles.right}>
                <Text variant="label">{formatMoney(item.total_minor, item.currency)}</Text>
                <View style={[styles.badge, active.includes(item.status) && styles.badgeActive]}>
                  <Text variant="caption" style={active.includes(item.status) ? { color: colors.accentText } : undefined}>
                    {statusLabel[item.status as OrderStatus] ?? item.status}
                  </Text>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}

function Analytics({ stats, days, onDays }: { stats: SellerStats | null | undefined; days: (typeof PERIODS)[number]; onDays: (d: (typeof PERIODS)[number]) => void }) {
  const styles = useStyles();
  const t = stats?.totals;
  const top = (stats?.listings ?? []).filter((l) => l.views || l.impressions || l.favorites).sort((a, b) => b.views - a.views).slice(0, 5);
  const maxDay = Math.max(1, ...(stats?.daily ?? []).map((d) => d.views));
  return (
    <View style={styles.analytics}>
      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Chip key={p} label={`${p} дней`} selected={days === p} onPress={() => onDays(p)} />
        ))}
      </View>
      {stats === undefined ? null : !t ? (
        <Text tone="muted">Статистика пока недоступна. Попробуйте позже.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            <Metric label="Просмотры букетов" value={t.views} hint={`${t.viewers} чел.`} />
            <Metric label="Показы в ленте" value={t.impressions} />
            <Metric label="В избранном" value={t.favorites} />
            <Metric label="Заказы" value={t.orders} hint={t.revenue_minor ? formatMoney(t.revenue_minor) : undefined} />
          </View>
          <View style={styles.chartCard}>
            <Text variant="label" tone="muted">Просмотры по дням</Text>
            <View style={styles.chart}>
              {(stats?.daily ?? []).slice(-30).map((d) => (
                <View key={d.day} style={styles.barSlot} accessibilityLabel={`${d.day}: ${d.views}`}>
                  <View style={[styles.bar, { height: `${Math.max(4, (d.views / maxDay) * 100)}%` }, !d.views && styles.barEmpty]} />
                </View>
              ))}
            </View>
          </View>
          {top.length ? (
            <>
              <Text variant="heading" style={styles.section}>Популярные букеты</Text>
              <View style={styles.topList}>
                {top.map((l) => (
                  <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/listing/[id]', params: { id: l.id } })} style={styles.row}>
                    <Text numberOfLines={1} style={styles.rowText}>{l.title}</Text>
                    <Text variant="caption" tone="muted">{l.views} просм. · {l.favorites} ♥</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </>
      )}
      <Text variant="heading" style={styles.section}>Продажи</Text>
    </View>
  );
}

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.metric}>
      <Text variant="title">{value.toLocaleString('ru-RU')}</Text>
      <Text variant="caption" tone="muted">{label}</Text>
      {hint ? <Text variant="caption" tone="faint">{hint}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  title: { marginBottom: space.lg },
  warn: { backgroundColor: colors.accent, borderRadius: radius.lg, padding: space.lg, gap: 2, marginBottom: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { gap: space.sm, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  rowText: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 4 },
  badge: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  badgeActive: { backgroundColor: colors.accent },
  analytics: { gap: space.sm, marginBottom: space.sm },
  periods: { flexDirection: 'row', gap: space.sm, marginBottom: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metric: { width: '48%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  chartCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 2 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { backgroundColor: colors.accent, borderRadius: 2 },
  barEmpty: { backgroundColor: colors.border },
  section: { marginTop: space.lg },
  topList: { gap: space.sm },
}));
