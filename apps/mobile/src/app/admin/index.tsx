import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AdminShell, useAdminStyles, Stat } from '@/components/admin/shell';
import { Chip, Text } from '@/components/ui';
import { type Dashboard, fetchDashboard } from '@/lib/admin';
import { formatMoney, formatPoints } from '@/lib/format';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const SOURCES = ['ios', 'telegram', 'web'] as const;
const SOURCE_LABEL: Record<(typeof SOURCES)[number], string> = { ios: 'iPhone', telegram: 'Telegram', web: 'сайт' };

const funnelSteps: { key: string; label: string }[] = [
  { key: 'swipe', label: 'Смотрели ленту' },
  { key: 'listing_opened', label: 'Открыли букет' },
  { key: 'checkout_started', label: 'Начали оформление' },
  { key: 'order_created', label: 'Создали заказ' },
  { key: 'payment_claimed', label: 'Нажали «Я оплатил»' },
  { key: 'order_completed', label: 'Получили букет' },
];

export default function AdminHome() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const styles = useStyles();
  const [days, setDays] = useState(7);
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    fetchDashboard(days).then(setD).catch(() => setError(true));
  }, [days]);
  useEffect(load, [load]);

  const top = d ? Math.max(1, ...funnelSteps.map((s) => d.funnel[s.key] ?? 0)) : 1;
  const maxDaily = d ? Math.max(1, ...d.daily.map((x) => x.visitors)) : 1;

  return (
    <AdminShell
      title="Сводка"
      actions={
        <View style={adminStyles.row}>
          {[1, 7, 30].map((n) => (
            <Chip key={n} label={n === 1 ? 'Сегодня' : `${n} дней`} selected={days === n} onPress={() => setDays(n)} />
          ))}
        </View>
      }>
      {error ? <Text tone="danger">Не удалось загрузить данные.</Text> : null}
      {!d ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={adminStyles.grid}>
            <Stat label="Проверить оплаты" value={String(d.payments_to_check)} hint="ждут подтверждения" accent={d.payments_to_check > 0} />
            <Stat label="На модерации" value={String(d.listings_pending)} hint="букетов" accent={d.listings_pending > 0} />
            <Stat label="Оборот (оплаченные)" value={formatMoney(d.gmv_minor)} hint={`${d.orders_paid} заказов`} />
            <Stat label="Заказов создано" value={String(d.orders_new)} hint={`получено: ${d.orders_completed}`} />
            <Stat label="Новые пользователи" value={String(d.users_new)} hint={`всего ${d.users_total}`} />
            <Stat label="Букетов в ленте" value={String(d.listings_active)} hint={`продавцов: ${d.sellers_total}`} />
            <Stat label="Баллов начислено" value={formatPoints(d.points_issued)} />
            <Stat
              label="Свайпы"
              value={String((d.swipes.left ?? 0) + (d.swipes.up ?? 0) + (d.swipes.right ?? 0))}
              hint={`← ${d.swipes.left ?? 0} · ↑ ${d.swipes.up ?? 0} · → ${d.swipes.right ?? 0}`}
            />
          </View>

          {d.opens ? (
            <>
              <Text variant="heading" style={adminStyles.section}>Запуски и входы</Text>
              <View style={adminStyles.grid}>
                <Stat
                  label="Запуски"
                  value={String(Object.values(d.opens).reduce((a, b) => a + b, 0))}
                  hint={`${d.opens_people ?? 0} чел. · ${SOURCES.map((k) => `${SOURCE_LABEL[k]} ${d.opens?.[k] ?? 0}`).join(' · ')}`}
                />
                <Stat
                  label="Входы в аккаунт"
                  value={String(Object.values(d.sign_ins ?? {}).reduce((a, b) => a + b, 0))}
                  hint={Object.entries(d.sign_ins ?? {}).map(([k, n]) => `${k} ${n}`).join(' · ') || 'пока нет'}
                />
              </View>
            </>
          ) : null}

          <Text variant="heading" style={adminStyles.section}>Воронка (уникальные люди)</Text>
          <View style={adminStyles.card}>
            {funnelSteps.map((s) => {
              const n = d.funnel[s.key] ?? 0;
              return (
                <View key={s.key} style={styles.funnelRow}>
                  <Text style={styles.funnelLabel}>{s.label}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.bar, { width: `${(n / top) * 100}%` }]} />
                  </View>
                  <Text variant="label" style={styles.funnelValue}>{n}</Text>
                </View>
              );
            })}
          </View>

          <Text variant="heading" style={adminStyles.section}>Посетители и заказы по дням</Text>
          <View style={[adminStyles.card, styles.chart]}>
            {d.daily.map((x) => (
              <View key={x.day} style={styles.col}>
                <Text variant="caption" tone="muted">{x.visitors}</Text>
                <View style={[styles.colBar, { height: Math.max(2, (x.visitors / maxDaily) * 120) }]} />
                <Text variant="caption" tone="accent">{x.orders || ''}</Text>
                <Text variant="caption" tone="faint">{x.day.slice(8, 10)}.{x.day.slice(5, 7)}</Text>
              </View>
            ))}
          </View>
          <Text variant="caption" tone="faint">Столбик — посетители, лаймовая цифра — заказы.</Text>
        </>
      )}
    </AdminShell>
  );
}

const useStyles = makeStyles((colors) => ({
  funnelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  funnelLabel: { width: 180 },
  funnelValue: { width: 48, textAlign: 'right' },
  barTrack: { flex: 1, height: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  bar: { height: 12, backgroundColor: colors.accent, borderRadius: radius.pill },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs, flexWrap: 'nowrap', overflow: 'hidden' },
  col: { flex: 1, alignItems: 'center', gap: 4, minWidth: 18 },
  colBar: { width: '70%', backgroundColor: colors.info, borderRadius: 4 },
}));
