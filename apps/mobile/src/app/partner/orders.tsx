import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { OfficeHeading, OfficeNote, OfficePage, OfficeWelcome, useOfficeStyles } from '@/components/office/kit';
import { Chip, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { myPaymentDetails } from '@/lib/payments';
import { type OrderStatus, statusLabel } from '@/lib/orders';
import { useSellerMode } from '@/lib/seller-mode';
import { type Sale, mySales } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const ACTIVE = ['awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup'];
const DONE = ['completed', 'cancelled', 'refunded'];
const FILTERS = ['Все', 'Активные', 'Проверка оплаты', 'Завершённые'] as const;
type Filter = (typeof FILTERS)[number];
const deliveryLabel: Record<string, string> = { pickup: 'Самовывоз', delivery_recipient: 'Доставка', delivery_buyer: 'Доставка', delivery_gift: 'Доставка (подарок)' };

function matches(s: Sale, f: Filter) {
  if (f === 'Активные') return ACTIVE.includes(s.status);
  if (f === 'Проверка оплаты') return s.status === 'awaiting_confirmation';
  if (f === 'Завершённые') return DONE.includes(s.status);
  return true;
}

/** Shop orders: filters on top, every order opens its page (/sale/[id]) where the shop confirms payment and moves it on. */
export default function SalesScreen() {
  const office = useOfficeStyles();
  const styles = useStyles();
  const colors = useColors();
  const { seller } = useSellerMode();
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [hasPayment, setHasPayment] = useState(true);
  const [filter, setFilter] = useState<Filter>('Все');

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      mySales().then(setSales).catch(() => setSales([]));
      myPaymentDetails(seller.id).then((d) => setHasPayment(d.length > 0)).catch(() => {});
    }, [seller]),
  );

  if (!seller) return null;
  const shown = (sales ?? []).filter((s) => matches(s, filter));
  const checking = (sales ?? []).filter((s) => s.status === 'awaiting_confirmation');

  return (
    <OfficePage>
      <OfficeHeading title="Заказы" count={sales?.length ?? undefined} />
      {!hasPayment ? (
        <OfficeNote tone="accent" icon="qr-code-outline" text="Добавьте QR для оплаты: без него покупатели не смогут оформить заказ" onPress={() => router.navigate('/partner/payment')} />
      ) : null}
      {checking.length && filter !== 'Проверка оплаты' ? (
        <OfficeNote icon="time-outline" text={`Проверьте оплату: ${checking.length === 1 ? `заказ №${checking[0].number}` : `${checking.length} заказа`}`} onPress={() => setFilter('Проверка оплаты')} />
      ) : null}
      {sales === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : !sales.length ? (
        <OfficeWelcome
          tag="Приём заказов открыт"
          title="Пора собрать первый заказ"
          text={hasPayment
            ? 'Загрузите ещё букетов и проверьте витрину. Когда покупатель оформит заказ, он появится здесь'
            : 'Добавьте QR магазина и проверьте витрину. Когда покупатель оформит заказ, он появится здесь'}
          action={hasPayment
            ? { title: 'Добавить товар', onPress: () => router.navigate({ pathname: '/partner/listings', params: { new: '1' } }) }
            : { title: 'Настроить оплату', onPress: () => router.navigate('/partner/payment') }}
        />
      ) : (
        <>
          <View style={styles.filters}>
            {FILTERS.map((f) => (
              <Chip key={f} label={f} selected={filter === f} onPress={() => setFilter(f)} />
            ))}
          </View>
          {!shown.length ? <Text tone="muted">Таких заказов пока нет</Text> : null}
          <View style={styles.list}>
            {shown.map((item) => {
              const on = ACTIVE.includes(item.status);
              return (
                <Pressable key={item.id} style={office.row} onPress={() => router.push({ pathname: '/sale/[id]', params: { id: item.id } })}>
                  <View style={office.rowText}>
                    <Text variant="heading" numberOfLines={1}>{item.listing_title}</Text>
                    <Text variant="caption" tone="muted">
                      №{item.number} · {new Date(item.created_at).toLocaleDateString('ru-RU')} · {deliveryLabel[item.delivery_type] ?? ''}
                    </Text>
                  </View>
                  <View style={styles.right}>
                    <Text variant="label">{formatMoney(item.total_minor, item.currency)}</Text>
                    <View style={[styles.badge, on && styles.badgeActive]}>
                      <Text variant="caption" style={on ? { color: colors.accentText } : undefined}>
                        {statusLabel[item.status as OrderStatus] ?? item.status}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </OfficePage>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { paddingVertical: space.xxxl, alignItems: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  list: { gap: space.sm },
  right: { alignItems: 'flex-end', gap: 4 },
  badge: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  badgeActive: { backgroundColor: colors.accent },
}));
