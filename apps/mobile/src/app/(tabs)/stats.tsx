import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Chip, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { formatDay, listingsQuotaText, myPlanStatus, type MyPlanStatus, plansPurchasable } from '@/lib/plans';
import { useSellerTab } from '@/lib/seller-mode';
import { mySellerStats, type SellerStats } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const PERIODS = [7, 30, 90] as const;

/** Seller dashboard: plan, views, favorites, orders and the most viewed bouquets. */
export default function StatsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const { seller } = useSellerTab();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [stats, setStats] = useState<SellerStats | null | undefined>(undefined);
  const [plan, setPlan] = useState<MyPlanStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      setFailed(false);
      mySellerStats(days)
        .then(setStats)
        .catch(() => {
          setStats(null);
          setFailed(true);
        });
      myPlanStatus().then(setPlan).catch(() => setPlan(null));
    }, [seller, days]),
  );

  if (!session || seller === null) {
    return (
      <Screen>
        <Text variant="title">Сводка</Text>
        <EmptyState icon="storefront" title="Станьте продавцом" text="Статистика появится после регистрации продавца." action={{ title: 'Стать продавцом', href: '/become-seller' }} />
      </Screen>
    );
  }
  if (seller === undefined || stats === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const t = stats?.totals;
  const top = (stats?.listings ?? []).filter((l) => l.views || l.impressions || l.favorites).sort((a, b) => b.views - a.views).slice(0, 5);
  const maxDay = Math.max(1, ...(stats?.daily ?? []).map((d) => d.views));

  return (
    <Screen scroll>
      <Text variant="title">Сводка</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push('/shop/edit')} style={styles.sellerRow}>
        <Text tone="muted" numberOfLines={1} style={styles.flexShrink}>{seller.name}</Text>
        {seller.verified_at ? <VerifiedBadge size={16} /> : null}
        <Text variant="caption" tone="accent">Профиль продавца</Text>
      </Pressable>

      <Button
        title="Добавить букет"
        icon={<Ionicons name="add" size={20} color={colors.accentText} />}
        onPress={() => router.push({ pathname: '/sell', params: { new: '1' } })}
        disabled={!!plan && plan.remaining < 1}
      />

      {plan ? (
        <Pressable accessibilityRole="button" disabled={!plansPurchasable} onPress={() => router.push('/plans')} style={styles.card}>
          <View style={styles.flex}>
            <Text variant="label">
              Тариф «{plan.plan.name}»{plan.active_until ? ` до ${formatDay(plan.active_until)}` : ''}
            </Text>
            <Text variant="caption" tone="muted">
              {listingsQuotaText(plan.plan)}, осталось {plan.remaining}
            </Text>
          </View>
          {plansPurchasable ? <Text variant="label" tone="accent">Тарифы</Text> : null}
        </Pressable>
      ) : null}

      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Chip key={p} label={`${p} дней`} selected={days === p} onPress={() => setDays(p)} />
        ))}
      </View>

      {failed || !t ? (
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

          <Text variant="heading" style={styles.section}>Популярные букеты</Text>
          {top.length === 0 ? (
            <Text tone="muted">
              {t.active_listings ? 'Пока никто не смотрел ваши букеты за этот период.' : 'Добавьте букет: после проверки он появится в ленте, и здесь будут просмотры.'}
            </Text>
          ) : (
            <View style={styles.list}>
              {top.map((l) => (
                <Pressable
                  key={l.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/listing/[id]', params: { id: l.id } })}
                  style={styles.row}>
                  <Text numberOfLines={1} style={styles.flex}>{l.title}</Text>
                  <Text variant="caption" tone="muted">
                    {l.views} просм. · {l.favorites} ♥
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <Button title="Все мои букеты" variant="ghost" onPress={() => router.push('/sell')} style={styles.section} />
        </>
      )}
    </Screen>
  );
}

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.metric}>
      <Text variant="title">{value.toLocaleString('ru-RU')}</Text>
      <Text variant="caption" tone="muted">{label}</Text>
      {hint ? <Text variant="caption" tone="faint">{hint}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs, marginBottom: space.lg },
  flexShrink: { flexShrink: 1 },
  flex: { flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginTop: space.md },
  periods: { flexDirection: 'row', gap: space.sm, marginTop: space.xl, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metric: { width: '48%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  chartCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, marginTop: space.sm },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 2 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { backgroundColor: colors.accent, borderRadius: 2 },
  barEmpty: { backgroundColor: colors.border },
  section: { marginTop: space.xl, marginBottom: space.sm },
  list: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
}));
