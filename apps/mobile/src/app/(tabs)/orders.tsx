import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { photoUrl } from '@/lib/listings';
import { myOrders, type Order, orderPhoto, statusLabel } from '@/lib/orders';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const activeStatuses = ['created', 'awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup'];

export default function OrdersScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      myOrders().then(setOrders).catch(() => setOrders([]));
    }, [session]),
  );

  if (!session) {
    return (
      <Screen>
        <Text variant="title">Заказы</Text>
        <EmptyState icon="receipt" title="Войдите, чтобы видеть заказы" text="Здесь будут ваши покупки и их статусы." action={{ title: 'Войти', href: '/auth' }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" style={styles.title}>Заказы</Text>
      {orders === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : orders.length === 0 ? (
        <EmptyState icon="receipt" title="Пока нет заказов" text="Выберите букет в ленте или каталоге." action={{ title: 'К букетам', href: '/' }} />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}>
              {orderPhoto(item) ? (
                <Image source={{ uri: photoUrl(orderPhoto(item)!) }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Ionicons name="flower" size={22} color={colors.textMuted} />
                </View>
              )}
              <View style={styles.rowText}>
                <Text variant="heading" numberOfLines={1}>{item.listing?.title ?? `Заказ №${item.number}`}</Text>
                {item.seller?.name ? <Text variant="caption" tone="muted" numberOfLines={1}>{item.seller.name}</Text> : null}
                <Text variant="caption" tone="muted">
                  №{item.number} · {new Date(item.created_at).toLocaleDateString('ru-RU')}
                </Text>
              </View>
              <View style={styles.right}>
                <Text variant="label">{formatMoney(item.total_minor)}</Text>
                <View style={[styles.badge, activeStatuses.includes(item.status) && styles.badgeActive]}>
                  <Text variant="caption" style={activeStatuses.includes(item.status) ? styles.badgeTextActive : undefined}>
                    {statusLabel[item.status]}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { gap: space.sm, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  thumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  rowText: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: space.xs },
  badge: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  badgeActive: { backgroundColor: colors.accent },
  badgeTextActive: { color: colors.accentText },
}));
