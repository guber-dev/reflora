import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  OfficeHeading,
  OfficeMetric,
  OfficeMetrics,
  OfficeNote,
  OfficePage,
  OfficeTag,
  OfficeTitle,
  OfficeWelcome,
  useOfficeStyles,
} from '@/components/office/kit';
import { Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { formatMoney } from '@/lib/format';
import { type OrderStatus, statusLabel } from '@/lib/orders';
import { myPaymentDetails } from '@/lib/payments';
import { useSellerMode } from '@/lib/seller-mode';
import { type MyListing, type Sale, type SellerStats, myListings, mySales, mySellerStats } from '@/lib/selling';
import { contactSupport } from '@/lib/support';
import { space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

/** Cabinet home: shop name, three numbers, what needs attention now, and the first step for a new shop. */
export default function SellerHomeScreen() {
  const office = useOfficeStyles();
  const styles = useStyles();
  const { seller } = useSellerMode();
  const [listings, setListings] = useState<MyListing[] | null>(null);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [stats, setStats] = useState<SellerStats | null>(null);
  const [hasPayment, setHasPayment] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!seller) return;
      myListings(seller.id).then(setListings).catch(() => setListings([]));
      mySales().then(setSales).catch(() => setSales([]));
      mySellerStats(30).then(setStats).catch(() => setStats(null));
      myPaymentDetails(seller.id).then((d) => setHasPayment(d.length > 0)).catch(() => {});
    }, [seller]),
  );

  if (!seller) return null;

  const active = (listings ?? []).filter((l) => l.status === 'active').length;
  const pending = (listings ?? []).filter((l) => l.status === 'pending_review').length;
  const rejected = (listings ?? []).filter((l) => l.status === 'rejected').length;
  const checking = (sales ?? []).filter((s) => s.status === 'awaiting_confirmation');
  const recent = (sales ?? []).slice(0, 4);

  return (
    <OfficePage>
      <OfficeTitle
        title={seller.name}
        after={seller.verified_at ? <VerifiedBadge size={26} /> : null}
        right={
          seller.verified_at
            ? <OfficeTag icon="shield-checkmark-outline" label="Проверенный магазин" />
            : <OfficeTag icon="shield-checkmark-outline" label="Получить галочку" onPress={() => router.push('/shop/verify')} />
        }
      />
      <OfficeMetrics>
        <OfficeMetric icon="cube-outline" label="В ленте" value={listings === null ? '…' : active} onPress={() => router.navigate('/partner/listings')} />
        <OfficeMetric icon="bag-handle-outline" label="Заказы за 30 дней" value={stats ? stats.totals.orders : '…'} hint={stats?.totals.revenue_minor ? formatMoney(stats.totals.revenue_minor) : undefined} onPress={() => router.navigate('/partner/orders')} />
        <OfficeMetric icon="eye-outline" label="Просмотры за 30 дней" value={stats ? stats.totals.views : '…'} hint={stats ? `${stats.totals.favorites.toLocaleString('ru-RU')} в вишлистах` : undefined} onPress={() => router.navigate('/partner/stats')} />
      </OfficeMetrics>

      {!hasPayment ? (
        <OfficeNote tone="accent" icon="qr-code-outline" text="Добавьте QR для оплаты: без него покупатели не смогут оформить заказ" onPress={() => router.navigate('/partner/payment')} />
      ) : null}
      {checking.length ? (
        <OfficeNote icon="bag-handle-outline" text={`Проверьте оплату по заказу №${checking[0].number}${checking.length > 1 ? ` и ещё ${checking.length - 1}` : ''}`} onPress={() => router.push({ pathname: '/sale/[id]', params: { id: checking[0].id } })} />
      ) : null}
      {rejected ? (
        <OfficeNote tone="danger" icon="alert-circle-outline" text={`Отклонено товаров: ${rejected}. Исправьте и отправьте на проверку снова`} onPress={() => router.navigate('/partner/listings')} />
      ) : null}
      {pending ? <OfficeNote icon="time-outline" text={`На проверке: ${pending}`} /> : null}

      {sales !== null && !sales.length ? (
        <OfficeWelcome
          tag="Приём заказов открыт"
          title={active ? 'Пора собрать первый заказ' : 'Загрузите первый букет'}
          text={active
            ? 'Покупатели уже видят ваши букеты в ленте. Когда кто-то оформит заказ, он появится здесь'
            : 'Фото, цена и состав: после проверки букет появится в ленте у покупателей, которым нравятся такие цветы'}
          action={!hasPayment
            ? { title: 'Настроить оплату', onPress: () => router.navigate('/partner/payment') }
            : { title: 'Добавить товар', onPress: () => router.navigate({ pathname: '/partner/listings', params: { new: '1' } }) }}
        />
      ) : recent.length ? (
        <>
          <OfficeHeading
            title="Последние заказы"
            right={
              <Pressable accessibilityRole="link" onPress={() => router.navigate('/partner/orders')}>
                <Text variant="label" tone="accent">Все заказы</Text>
              </Pressable>
            }
          />
          <View style={styles.list}>
            {recent.map((s) => (
              <Pressable key={s.id} style={office.row} onPress={() => router.push({ pathname: '/sale/[id]', params: { id: s.id } })}>
                <View style={office.rowText}>
                  <Text variant="label" numberOfLines={1}>{s.listing_title}</Text>
                  <Text variant="caption" tone="muted">№{s.number} · {statusLabel[s.status as OrderStatus] ?? s.status}</Text>
                </View>
                <Text variant="label">{formatMoney(s.total_minor, s.currency)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <OfficeHeading title="Быстрые действия" />
      <View style={styles.actions}>
        <Action title="Добавить один товар" text="Несколько фото, цена и состав" onPress={() => router.navigate({ pathname: '/partner/listings', params: { new: '1' } })} />
        <Action title="Массовая загрузка" text="Много товаров сразу: фото, названия, цены" onPress={() => router.navigate({ pathname: '/partner/listings', params: { bulk: '1' } })} />
        <Action title="Моя витрина" text="Как магазин видят покупатели" onPress={() => router.push({ pathname: '/seller/[id]', params: { id: seller.id } })} />
        <Action title="Как добавить товар" text="Короткая инструкция" onPress={() => router.push('/seller-help')} />
        <Action title="Поддержка" text="Ответим в Telegram" onPress={() => { contactSupport().catch(() => undefined); }} />
      </View>
    </OfficePage>
  );
}

function Action({ title, text, onPress }: { title: string; text: string; onPress: () => void }) {
  const office = useOfficeStyles();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[office.row, styles.action]}>
      <View style={office.rowText}>
        <Text variant="label">{title}</Text>
        <Text variant="caption" tone="muted">{text}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  list: { gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1, flexBasis: 220 },
}));
