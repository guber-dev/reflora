import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { myPaymentDetails } from '@/lib/payments';
import { type OrderStatus, statusLabel } from '@/lib/orders';
import { useSellerTab } from '@/lib/seller-mode';
import { type Sale, mySales } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const active = ['awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup'];
const deliveryLabel: Record<string, string> = { pickup: 'Самовывоз', delivery_recipient: 'Доставка', delivery_buyer: 'Доставка' };

/** Seller's orders: what was bought, when and in which state. */
export default function SalesScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { seller } = useSellerTab();
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [hasPayment, setHasPayment] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      mySales().then(setSales).catch(() => setSales([]));
      myPaymentDetails(seller.id).then((d) => setHasPayment(!!d)).catch(() => {});
    }, [seller]),
  );

  if (seller === null) {
    return (
      <Screen>
        <Text variant="title">Продажи</Text>
        <EmptyState icon="storefront" title="Станьте продавцом" text="Здесь будут заказы на ваши букеты." action={{ title: 'Стать продавцом', href: '/become-seller' }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" style={styles.title}>Продажи</Text>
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
      ) : sales.length === 0 ? (
        <EmptyState icon="bag-handle" title="Пока нет заказов" text="Когда покупатель оформит заказ на ваш букет, он появится здесь." />
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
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
}));
