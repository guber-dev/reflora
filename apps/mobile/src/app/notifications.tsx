// Design kit «Уведомления»: upcoming dates of close people and what is happening with my orders.
// Built from data the app already has (no separate notifications table): dates within 30 days and recent orders.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/ui';
import { countdown, MONTHS, mySpecialDates, type SpecialDate, sortUpcoming } from '@/lib/dates';
import { formatSlot, myOrders, type Order, statusLabel } from '@/lib/orders';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

type Upcoming = SpecialDate & { next: string; days: number };

export default function NotificationsScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const [data, setData] = useState<{ dates: Upcoming[]; orders: Order[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      Promise.all([mySpecialDates().catch(() => []), myOrders().catch(() => [])]).then(([dates, orders]) =>
        setData({
          dates: sortUpcoming(dates).filter((d) => d.days >= 0 && d.days <= 30),
          orders: Array.isArray(orders) ? orders.slice(0, 15) : [],
        }),
      );
    }, []),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Уведомления')}</Text>
        <View style={styles.headSpacer} />
      </View>
      {data === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {data.dates.length ? <Text variant="label" tone="muted" style={styles.section}>{t('Скоро')}</Text> : null}
          {data.dates.map((d) => {
            const [, mm, dd] = d.next.split('-').map(Number);
            return (
              <Row
                key={d.id}
                icon="gift-outline"
                title={d.name}
                text={`${countdown(d.days)} · ${dd} ${MONTHS[mm - 1]}. ${t('Выберите подарок заранее')}`}
                onPress={() => router.push({ pathname: '/date-edit', params: { id: d.id } })}
              />
            );
          })}

          {data.orders.length ? <Text variant="label" tone="muted" style={styles.section}>{t('Заказы')}</Text> : null}
          {data.orders.map((o) => (
            <Row
              key={o.id}
              icon={o.status === 'in_delivery' ? 'car-outline' : o.status === 'completed' ? 'checkmark-circle-outline' : 'bag-handle-outline'}
              title={`${t('Заказ')} № ${o.number} · ${statusLabel[o.status]}`}
              text={[o.listing?.title, o.delivery_at ? formatSlot(o.delivery_at) : null].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })}
            />
          ))}

          {!data.dates.length && !data.orders.length ? (
            <View style={styles.empty}>
              <Ionicons name="notifications-outline" size={40} color={colors.textMuted} />
              <Text tone="muted" style={styles.emptyText}>
                {t('Здесь появятся статусы заказов и напоминания о важных датах')}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => router.push('/dates')} hitSlop={6}>
                <Text variant="label" tone="accent">{t('Добавить важную дату')}</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Row({ icon, title, text, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={21} color={colors.brand} />
      </View>
      <View style={styles.rowText}>
        <Text variant="label" numberOfLines={1}>{title}</Text>
        {text ? <Text variant="caption" tone="muted" numberOfLines={2}>{text}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
  section: { marginTop: 14, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  empty: { alignItems: 'center', gap: 12, marginTop: 80, paddingHorizontal: 24 },
  emptyText: { textAlign: 'center' },
}));
