import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { useAuth } from '@/lib/auth';
import { contactSupport } from '@/lib/support';
import { formatDay, listingsQuotaText, myPlanStatus, type MyPlanStatus, plansEnabled, plansPurchasable } from '@/lib/plans';
import { useSellerMode } from '@/lib/seller-mode';
import { myListings, type MyListing } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Seller home: the main action is uploading bouquets; numbers live in «Продажи и аналитика». */
export default function SellerHomeScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const { seller } = useSellerMode();
  const [plan, setPlan] = useState<MyPlanStatus | null>(null);
  const [listings, setListings] = useState<MyListing[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      myPlanStatus().then(setPlan).catch(() => setPlan(null));
      myListings(seller.id).then(setListings).catch(() => setListings([]));
    }, [seller]),
  );

  if (!session || seller === null) {
    return (
      <Screen>
        <Text variant="title">Главная</Text>
        <EmptyState icon="storefront" title="Зарегистрируйте магазин" text="Загружайте букеты и получайте заказы после регистрации магазина." action={{ title: 'Зарегистрировать магазин', href: '/partner' }} />
      </Screen>
    );
  }
  if (seller === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const pending = (listings ?? []).filter((l) => l.status === 'pending_review').length;
  const rejected = (listings ?? []).filter((l) => l.status === 'rejected');
  const active = (listings ?? []).filter((l) => l.status === 'active').length;
  const limitReached = plansEnabled && !!plan && plan.remaining < 1;

  return (
    <Screen scroll>
      <View style={styles.head}>
        <Text variant="title">Главная</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Помощь" onPress={() => router.push('/seller-help')} style={styles.help}>
          <Ionicons name="help-circle-outline" size={20} color={colors.accent} />
          <Text variant="label" tone="accent">Помощь</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/shop/edit')} style={styles.sellerRow}>
        <Text tone="muted" numberOfLines={1} style={styles.flexShrink}>{seller.name}</Text>
        {seller.verified_at ? <VerifiedBadge size={16} /> : null}
        <Text variant="caption" tone="accent">Профиль магазина</Text>
      </Pressable>

      <View style={styles.hero}>
        <Ionicons name="camera" size={34} color={colors.accent} />
        <Text variant="heading" style={styles.center2}>Загрузите новый товар</Text>
        <Text variant="caption" tone="muted" style={styles.center2}>
          {limitReached
            ? `${plan?.next_slot_at ? `Следующий можно добавить ${formatDay(plan.next_slot_at)}.` : 'Лимит тарифа исчерпан.'}${plansPurchasable ? ' Чтобы публиковать больше, выберите другой тариф.' : ''}`
            : 'Фото, цена и описание: после проверки товар появится в ленте.'}
        </Text>
        <Button
          title="Добавить товар"
          icon={<Ionicons name="add" size={20} color={colors.accentText} />}
          onPress={() => router.push({ pathname: '/partner/listings', params: { new: '1' } })}
          disabled={limitReached}
          style={styles.fullWidth}
        />
        <Pressable accessibilityRole="button" onPress={() => router.push('/seller-help')}>
          <Text variant="caption" tone="accent">Как добавить товар</Text>
        </Pressable>
      </View>

      {plansEnabled && plan ? (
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

      {rejected.length ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/partner/listings')} style={styles.alert}>
          <Text variant="label" tone="danger">Отклонено: {rejected.length}</Text>
          <Text variant="caption" tone="muted">Исправьте и отправьте на проверку снова в разделе «Товары»</Text>
        </Pressable>
      ) : null}

      <Pressable accessibilityRole="button" onPress={() => router.push('/partner/listings')} style={styles.card}>
        <View style={styles.flex}>
          <Text variant="label">Мои товары</Text>
          <Text variant="caption" tone="muted">
            {listings === null ? 'Загрузка…' : `В ленте: ${active}${pending ? ` · на проверке: ${pending}` : ''}`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/partner/orders')} style={styles.card}>
        <View style={styles.flex}>
          <Text variant="label">Продажи и аналитика</Text>
          <Text variant="caption" tone="muted">Заказы, просмотры, избранное</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => contactSupport().catch(() => undefined)} style={styles.card}>
        <View style={styles.flex}>
          <Text variant="label">Поддержка</Text>
          <Text variant="caption" tone="muted">Вопрос или проблема: напишите нам в Telegram</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center2: { textAlign: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  help: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: space.xs },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs, marginBottom: space.lg },
  flexShrink: { flexShrink: 1 },
  flex: { flex: 1 },
  fullWidth: { alignSelf: 'stretch' },
  hero: { alignItems: 'center', gap: space.sm, padding: space.xl, borderRadius: radius.lg, backgroundColor: colors.surface, marginBottom: space.md },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginBottom: space.md },
  alert: { padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: 2, marginBottom: space.md, borderWidth: 1, borderColor: colors.danger },
}));
