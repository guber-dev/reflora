import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { PhotoViewer } from '@/components/photo-viewer';
import { Button, Screen, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { formatSlot, type OrderStatus, statusLabel } from '@/lib/orders';
import {
  advanceOrder,
  confirmPayment,
  deliveryInfo,
  type DeliveryInfo,
  fetchSale,
  privateImageUrl,
  rejectPayment,
  type SaleDetail,
} from '@/lib/payments';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const open = ['paid', 'accepted', 'in_delivery', 'ready_for_pickup'];

/** Seller's view of one order: check the receipt, confirm payment, move the order forward. */
export default function SaleScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [sale, setSale] = useState<SaleDetail | null | undefined>(undefined);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [viewer, setViewer] = useState(false);
  const [info, setInfo] = useState<DeliveryInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const s = await fetchSale(id!).catch(() => null);
    setSale(s);
    const path = s?.payments
      ?.slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .find((p) => p.receipt_path)?.receipt_path;
    setReceipt(path ? await privateImageUrl('payment-receipts', path) : null);
    if (s && open.includes(s.status)) setInfo(await deliveryInfo(s.id));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/partner/orders'));

  if (sale === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!sale) {
    return (
      <Screen>
        <Text variant="heading">Заказ не найден</Text>
        <Button title="К продажам" variant="secondary" onPress={back} style={styles.cta} />
      </Screen>
    );
  }

  const s = sale;
  const direct = s.payment_mode === 'direct';
  const pickup = s.delivery_type === 'pickup';

  async function run(kind: string, fn: () => Promise<void>) {
    setError(null);
    setBusy(kind);
    try {
      await fn();
      await load();
    } catch {
      setError('Не получилось. Обновите экран и попробуйте ещё раз.');
    } finally {
      setBusy(null);
    }
  }

  const next: { to: string; title: string } | null =
    s.status === 'paid'
      ? { to: 'accepted', title: 'Принять и собирать' }
      : s.status === 'accepted'
        ? pickup
          ? { to: 'ready_for_pickup', title: 'Готов к самовывозу' }
          : { to: 'in_delivery', title: 'Передан в доставку' }
        : s.status === 'in_delivery' || s.status === 'ready_for_pickup'
          ? { to: 'completed', title: 'Покупатель получил' }
          : null;

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Продажи" variant="ghost" onPress={back} />
      </View>
      <Text variant="caption" tone="muted">Заказ №{s.number}</Text>
      <Text variant="title">{statusLabel[s.status as OrderStatus] ?? s.status}</Text>
      <Text tone="muted" style={styles.sub}>{s.listing?.title}</Text>

      {s.status === 'created' ? (
        <Text tone="muted" style={styles.sub}>
          Покупатель оформил заказ и сейчас переводит {formatMoney(s.total_minor, s.currency)}. После перевода он прикрепит чек.
        </Text>
      ) : null}

      {s.status === 'awaiting_confirmation' ? (
        <View style={styles.box}>
          <Text variant="heading">Проверьте перевод</Text>
          <Text tone="muted">
            Сумма {formatMoney(s.total_minor, s.currency)}, комментарий «Flava {s.number}». Сверьте с приложением банка.
          </Text>
          {receipt ? (
            <Pressable onPress={() => setViewer(true)}>
              <Image source={{ uri: receipt }} style={styles.receipt} contentFit="contain" />
              <Text variant="caption" tone="muted" style={styles.centerText}>Нажмите, чтобы увеличить</Text>
            </Pressable>
          ) : (
            <Text tone="muted">Чек не прикреплён.</Text>
          )}
          {direct ? (
            <>
              <Button title="Деньги пришли" onPress={() => run('confirm', () => confirmPayment(s.id))} loading={busy === 'confirm'} />
              <Button
                title="Денег нет, отменить заказ"
                variant="ghost"
                onPress={() => run('reject', () => rejectPayment(s.id, 'Продавец не нашёл перевод'))}
                loading={busy === 'reject'}
              />
            </>
          ) : (
            <Text variant="caption" tone="faint">Этот заказ оплачен через Flava, оплату подтверждает администратор.</Text>
          )}
        </View>
      ) : null}

      {next ? (
        <Button title={next.title} onPress={() => run('advance', () => advanceOrder(s.id, next.to))} loading={busy === 'advance'} style={styles.cta} />
      ) : null}

      {error ? <Text tone="danger" style={styles.sub}>{error}</Text> : null}

      {info ? (
        <View style={styles.summary}>
          <Text variant="heading">{pickup ? 'Покупатель' : 'Получатель'}</Text>
          {info.recipient_name ? <Line label="Имя" value={info.recipient_name} /> : null}
          {info.phone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${info.phone}`)}>
              <Line label="Телефон" value={info.phone} />
            </Pressable>
          ) : null}
          {!pickup && info.address_line ? <Line label="Адрес" value={info.address_line} /> : null}
          {!pickup && info.address_comment ? <Line label="К адресу" value={info.address_comment} /> : null}
        </View>
      ) : null}

      <View style={styles.summary}>
        <Line label="Букет" value={formatMoney(s.item_price_minor, s.currency)} />
        {s.delivery_price_minor ? <Line label="Доставка" value={formatMoney(s.delivery_price_minor, s.currency)} /> : null}
        <Line label="Итого" value={formatMoney(s.total_minor, s.currency)} />
        <Line label="Получение" value={pickup ? 'Самовывоз' : 'Доставка'} />
        <Line label="Когда" value={s.delivery_at ? formatSlot(s.delivery_at) : 'Как можно скорее'} />
        {s.card_note ? <Line label="Открытка" value={s.card_note} /> : null}
        {s.comment ? <Line label="Комментарий" value={s.comment} /> : null}
        <Line label="Создан" value={new Date(s.created_at).toLocaleString('ru-RU')} />
      </View>

      {receipt ? <PhotoViewer urls={[receipt]} index={0} visible={viewer} onClose={() => setViewer(false)} /> : null}
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Text tone="muted">{label}</Text>
      <Text style={styles.lineValue}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center', marginTop: space.xs },
  top: { alignItems: 'flex-start', marginBottom: space.md },
  sub: { marginTop: space.sm },
  box: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.md },
  receipt: { width: '100%', aspectRatio: 0.75, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  cta: { marginTop: space.xl },
  summary: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.lg },
  lineValue: { flexShrink: 1, textAlign: 'right' },
}));
