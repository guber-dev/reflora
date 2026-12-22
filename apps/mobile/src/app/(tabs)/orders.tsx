// Заказы (design kit 15 · orders): «Мои заказы» / «Мне», «Сейчас» and «История», incoming gifts as surprise cards.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { gradient } from '@/components/bouquet-photo';
import { EmptyState } from '@/components/empty-state';
import { Chip, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { giftStatusText, type MyGift, myGifts } from '@/lib/gifts';
import { photoUrl } from '@/lib/listings';
import { formatSlot, myOrders, type Order, orderPhoto, statusLabel } from '@/lib/orders';
import { useTabBarSpace } from '@/lib/tab-bar';
import { makeStyles, useColors, useTheme } from '@/theme/theme';
import { locale, t, useT } from '@/lib/i18n';

const HEART = require('@/assets/images/onboarding/heart.webp');
const activeStatuses = ['created', 'awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup'];

/** Kit status chip tone: 1 waiting, 2 in progress, 3 received, 4 closed. */
function tone(status: string): 1 | 2 | 3 | 4 {
  if (status === 'created' || status === 'awaiting_confirmation') return 1;
  if (status === 'completed') return 3;
  if (activeStatuses.includes(status)) return 2;
  return 4;
}
const CHIP = {
  light: { 1: ['#FFF0E4', '#A95D1F'], 2: ['#E8EEFF', '#3C5598'], 3: ['#DFF6EB', '#26734B'], 4: ['#F3EEEF', '#756B70'] },
  dark: { 1: ['#422D22', '#F9C993'], 2: ['#313448', '#BDCAFA'], 3: ['#1B382F', '#A9E9CE'], 4: ['#292428', '#C4BABE'] },
} as const;

export default function OrdersScreen() {
  const t = useT();
  const styles = useStyles();
  const barSpace = useTabBarSpace();
  const colors = useColors();
  const { scheme } = useTheme();
  const { session } = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [gifts, setGifts] = useState<MyGift[]>([]);
  const [incoming, setIncoming] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      myOrders().then(setOrders).catch(() => setOrders([]));
      myGifts().then(setGifts).catch(() => undefined);
    }, [session]),
  );

  const top = (
    <View style={styles.top}>
      <Text variant="title" style={styles.topTitle}>{t('Заказы')}</Text>
    </View>
  );

  if (!session) {
    return (
      <Screen padded={false}>
        {top}
        <EmptyState icon="bag-handle-outline" title={t('Войди, чтобы видеть заказы')} text={t('Здесь будут твои покупки и подарки для тебя')} action={{ title: t('Войти'), href: '/auth' }} />
      </Screen>
    );
  }

  const active = (orders ?? []).filter((o) => activeStatuses.includes(o.status));
  const past = (orders ?? []).filter((o) => !activeStatuses.includes(o.status));
  const liveGift = gifts.find((g) => g.status !== 'completed');

  // History is grouped by the day the order was placed, newest day first.
  const pastDays: { day: string; items: Order[] }[] = [];
  for (const o of past) {
    const day = dayTitle(o.created_at);
    const last = pastDays[pastDays.length - 1];
    if (last && last.day === day) last.items.push(o);
    else pastDays.push({ day, items: [o] });
  }

  const orderCard = (o: Order, timeOnly = false) => {
    const [bg, fg] = CHIP[scheme][tone(o.status)];
    const photo = orderPhoto(o);
    return (
      <Pressable
        key={o.id}
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })}
        style={({ pressed }) => [styles.order, pressed && { opacity: 0.85 }]}>
        <View style={styles.between}>
          <Text variant="caption" tone="muted">
            № {o.number} ·{' '}
            {timeOnly
              ? new Date(o.created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
              : new Date(o.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}
          </Text>
          <View style={[styles.state, { backgroundColor: bg }]}>
            <Text style={[styles.stateText, { color: fg }]}>{statusLabel[o.status]}</Text>
          </View>
        </View>
        <View style={styles.preview}>
          {photo ? (
            <Image source={{ uri: photoUrl(photo) }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty]}>
              <Ionicons name="flower-outline" size={22} color={colors.textMuted} />
            </View>
          )}
          <View style={styles.previewText}>
            <Text variant="label" numberOfLines={1}>{o.listing?.title ?? `${t('Заказ')} №${o.number}`}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {[o.seller?.name, formatMoney(o.total_minor)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <View style={styles.recipient}>
          <Ionicons name={o.delivery_type === 'delivery_gift' ? 'gift-outline' : o.delivery_type === 'pickup' ? 'storefront-outline' : 'bicycle-outline'} size={15} color={colors.textMuted} />
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {o.delivery_type === 'delivery_gift' ? t('В подарок') : o.delivery_type === 'pickup' ? t('Самовывоз') : t('Доставка')}
            {' · '}
            {o.delivery_at ? formatSlot(o.delivery_at) : t('как можно скорее')}
          </Text>
        </View>
      </Pressable>
    );
  };

  const surpriseCard = (g: MyGift) => (
    <View key={g.id} style={[styles.surprise, gradient(scheme === 'dark' ? 'linear-gradient(110deg, #3a2329 0%, #47252f 100%)' : 'linear-gradient(110deg, #fff1ec 0%, #ffdee8 100%)', colors.accentSoft)]}>
      <Image source={HEART} style={styles.surpriseHeart} contentFit="contain" />
      <View style={styles.surpriseText}>
        <Text variant="caption" tone="muted">№ {g.number} · {g.status === 'completed' ? t('Подарок получен') : t('Тебе сюрприз')}</Text>
        <Text variant="heading">{giftStatusText(g)}</Text>
        <Text variant="caption" tone="muted">
          {g.delivery_at ? formatSlot(g.delivery_at) : g.sender_name ? `${t('От')}: ${g.sender_name}` : t('От кого-то из близких')}
        </Text>
        {g.card_note && g.status === 'completed' ? <Text variant="caption" numberOfLines={3}>«{g.card_note}»</Text> : null}
      </View>
    </View>
  );

  return (
    <Screen padded={false}>
      {top}
      <View style={styles.tabs}>
        <Chip label={t('Мои заказы')} selected={!incoming} onPress={() => setIncoming(false)} />
        <Chip label={`${t('Мне')}${gifts.length ? ` · ${gifts.length}` : ''}`} selected={incoming} onPress={() => setIncoming(true)} />
      </View>
      {orders === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : incoming ? (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: barSpace + 16 }]}>
          <Text variant="heading" style={styles.subtitle}>{t('Подарки для тебя')}</Text>
          {gifts.length ? (
            gifts.map(surpriseCard)
          ) : (
            <EmptyState icon="gift-outline" title={t('Здесь будут сюрпризы')} text={t('Поделись вишлистом, чтобы близким было проще выбрать подарок')} action={{ title: t('Открыть вишлист'), href: '/likes' }} />
          )}
          <View style={styles.info}>
            <Ionicons name="lock-closed" size={16} color={colors.brand} />
            <Text variant="caption" style={styles.infoText}>{t('Сюрприз остаётся сюрпризом: показываем этапы и время доставки')}</Text>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: barSpace + 16 }]}>
          {liveGift ? <Pressable onPress={() => setIncoming(true)}>{surpriseCard(liveGift)}</Pressable> : null}
          {active.length ? (
            <>
              <Text variant="heading" style={styles.subtitle}>{t('Сейчас')}</Text>
              {active.map((o) => orderCard(o))}
            </>
          ) : null}
          {past.length ? (
            <>
              <Text variant="heading" style={styles.subtitle}>{t('История')}</Text>
              {pastDays.map((g) => (
                <View key={g.day} style={styles.day}>
                  <Text variant="caption" tone="muted" style={styles.dayTitle}>{g.day}</Text>
                  {g.items.map((o) => orderCard(o, true))}
                </View>
              ))}
            </>
          ) : null}
          {!orders.length ? <EmptyState icon="bag-handle-outline" title={t('Пока нет заказов')} text={t('Выбери букет в ленте или каталоге')} action={{ title: t('Выбрать подарок'), href: '/catalog' }} /> : null}
        </ScrollView>
      )}
    </Screen>
  );
}

/** «Сегодня», «Вчера», «10 сентября», or with the year when it is not this year. */
function dayTitle(iso: string) {
  const d = new Date(iso);
  const key = (x: Date) => x.toDateString();
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key(d) === key(now)) return t('Сегодня');
  if (key(d) === key(yesterday)) return t('Вчера');
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

const useStyles = makeStyles((colors) => ({
  day: { gap: 10 },
  dayTitle: { marginTop: 6, marginLeft: 4 },
  top: { paddingHorizontal: 18, paddingTop: 10, minHeight: 65, justifyContent: 'center' },
  topTitle: { fontSize: 30, lineHeight: 36 },
  tabs: { flexDirection: 'row', gap: 7, paddingHorizontal: 18, paddingVertical: 3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, gap: 10 },
  subtitle: { marginTop: 14, marginBottom: 3 },
  order: { borderRadius: 20, backgroundColor: colors.surface, padding: 14, gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  state: { borderRadius: 12, paddingHorizontal: 9, paddingVertical: 5 },
  stateText: { fontSize: 12, fontWeight: '600' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 54, height: 54, borderRadius: 14, overflow: 'hidden' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  previewText: { flex: 1, minWidth: 0, gap: 2 },
  recipient: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, paddingVertical: 17, paddingHorizontal: 12, overflow: 'hidden' },
  surpriseHeart: { width: 60, height: 60, transform: [{ rotate: '-9deg' }] },
  surpriseText: { flex: 1, gap: 2 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12, marginTop: 8 },
  infoText: { flex: 1 },
}));
