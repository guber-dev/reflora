import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { SellerContact } from '@/components/seller-contact';
import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import { contactSupport } from '@/lib/support';
import { track } from '@/lib/analytics';
import { formatMoney } from '@/lib/format';
import { photoUrl } from '@/lib/listings';
import { open2gis } from '@/lib/maps';
import { cancelOrder, claimPayment, extendOrderHold, fetchOrder, formatSlot, getPayment, type Order, orderPhoto, type Payment, qrUrl, statusLabel } from '@/lib/orders';
import { orderPaymentOptions, type PaymentOption, type PickedImage, privateImageUrl, uploadReceipt } from '@/lib/payments';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  if (!until) return null;
  const left = Math.max(0, new Date(until).getTime() - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return { left, text: `${m}:${s.toString().padStart(2, '0')}` };
}

export default function OrderScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<null | 'claim' | 'cancel' | 'extend'>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PickedImage | null>(null);
  const [options, setOptions] = useState<PaymentOption[]>([]);
  const [optQr, setOptQr] = useState<Record<string, string | null>>({});
  const [chosen, setChosen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const o = await fetchOrder(id!);
    if (!o) return setMissing(true);
    setOrder(o);
    const p = await getPayment(id!).catch(() => null);
    setPayment(p);
    if (!p?.qr_image_path) setQr(null);
    else if (p.payment_mode === 'direct') setQr(await privateImageUrl('seller-qr', p.qr_image_path));
    else setQr(qrUrl(p.qr_image_path));
    if (p?.payment_mode === 'direct' && o.status === 'created') {
      const list = await orderPaymentOptions(id!);
      setOptions(list);
      const urls: Record<string, string | null> = {};
      await Promise.all(list.map(async (d) => { urls[d.id] = d.qr_image_path ? await privateImageUrl('seller-qr', d.qr_image_path) : null; }));
      setOptQr(urls);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const timer = useCountdown(order?.status === 'created' ? order.reserved_until : null);

  if (missing) {
    return (
      <Screen>
        <Text variant="heading">Заказ не найден</Text>
        <Button title="К заказам" variant="secondary" onPress={() => router.replace('/orders')} style={styles.cta} />
      </Screen>
    );
  }
  if (!order) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const expired = order.status === 'created' && timer?.left === 0;
  const direct = payment?.payment_mode === 'direct';
  const opt = options.find((x) => x.id === chosen) ?? options[0] ?? null;
  const shownQr = direct && opt ? optQr[opt.id] ?? null : qr;
  const shown = direct && opt ? { bank: opt.bank, holder_name: opt.holder_name, account: opt.account, note: opt.note } : payment;

  async function pickReceipt() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!r.canceled) setReceipt({ uri: r.assets[0].uri, mime: r.assets[0].mimeType });
  }

  async function run(kind: 'claim' | 'cancel' | 'extend') {
    setError(null);
    setBusy(kind);
    try {
      if (kind === 'claim') {
        if (direct && !receipt) {
          setError('Прикрепите скриншот или фото чека, чтобы магазин быстрее нашёл перевод.');
          return;
        }
        const path = receipt ? await uploadReceipt(receipt) : null;
        await claimPayment(order!.id, path);
        track('payment_claimed', { order_number: order!.number });
      } else if (kind === 'extend') {
        await extendOrderHold(order!.id);
      } else {
        await cancelOrder(order!.id, 'buyer_cancelled');
        track('order_cancelled', { order_number: order!.number, by: 'buyer' });
      }
      await load();
    } catch {
      setError(kind === 'claim' ? 'Время брони истекло или заказ уже изменился.' : kind === 'extend' ? 'Букет уже забронировал другой покупатель.' : 'Не получилось отменить заказ.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Заказы" variant="ghost" onPress={() => router.replace('/orders')} style={backButtonStyle} />
      </View>
      <Text variant="caption" tone="muted">Заказ №{order.number}</Text>
      <Text variant="title">{statusLabel[order.status]}</Text>
      <View style={styles.bouquet}>
        {orderPhoto(order) ? (
          <Image source={{ uri: photoUrl(orderPhoto(order)!) }} style={styles.bouquetPhoto} contentFit="cover" />
        ) : (
          <View style={[styles.bouquetPhoto, styles.bouquetEmpty]}>
            <Ionicons name="flower" size={28} color={colors.textMuted} />
          </View>
        )}
        <View style={styles.receiptText}>
          <Text variant="heading" numberOfLines={2}>{order.listing?.title}</Text>
          <Text tone="muted">{formatMoney(order.total_minor)}</Text>
        </View>
      </View>

      {order.status === 'created' && !expired ? (
        <View style={styles.payBox}>
          <View style={styles.amountRow}>
            <Text variant="heading" tone="dark">К оплате</Text>
            <Text variant="title" tone="dark">{formatMoney(order.total_minor)}</Text>
          </View>
          {direct && payment?.seller_name ? (
            <Text tone="darkMuted" style={styles.centerText}>Перевод напрямую магазину «{payment.seller_name}»</Text>
          ) : null}
          {direct && options.length > 1 ? (
            <View style={styles.chips}>
              <Text variant="caption" tone="darkMuted" style={styles.centerText}>Выберите банк, в который удобнее перевести</Text>
              <View style={styles.chipRow}>
                {options.map((x, i) => {
                  const on = x.id === (opt?.id ?? null);
                  return (
                    <Pressable key={x.id} onPress={() => setChosen(x.id)} style={[styles.chip, on && styles.chipOn]}>
                      <Text variant="label" tone={on ? 'accent' : 'dark'}>{x.bank || `QR ${i + 1}`}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          {shownQr ? (
            <Image source={{ uri: shownQr }} style={styles.qr} contentFit="contain" />
          ) : (
            <View style={[styles.qr, styles.qrEmpty]}>
              <Ionicons name="qr-code-outline" size={64} color={colors.paperMuted} />
              <Text tone="darkMuted" style={styles.centerText}>
                {direct && shown?.account ? 'Переведите по реквизитам ниже.' : 'QR-код не загружен. Напишите продавцу.'}
              </Text>
            </View>
          )}
          {shown?.bank || shown?.holder_name ? (
            <Text tone="dark" style={styles.centerText}>{[shown?.bank, shown?.holder_name].filter(Boolean).join(' · ')}</Text>
          ) : null}
          {shown?.account ? (
            <Text variant="heading" tone="dark" selectable style={styles.centerText}>{shown?.account}</Text>
          ) : null}
          {shown?.note ? <Text variant="caption" tone="darkMuted" style={styles.centerText}>{shown.note}</Text> : null}
          <Text variant="caption" tone="darkMuted" style={styles.centerText}>
            В комментарии к переводу укажите: {payment?.reference ?? `Flava ${order.number}`}
          </Text>
          {timer ? <Text variant="label" tone="dark" style={styles.centerText}>Бронь действует ещё {timer.text}</Text> : null}
        </View>
      ) : null}

      {expired ? (
        <Text tone="danger" style={styles.sub}>
          Время брони истекло. Если букет ещё свободен, забронируйте его снова. Если вы уже перевели деньги, напишите {direct ? 'магазину' : 'в поддержку'}.
        </Text>
      ) : null}
      {expired ? (
        <Button title="Забронировать снова" onPress={() => run('extend')} loading={busy === 'extend'} style={styles.cta} />
      ) : null}
      {expired && !direct ? (
        <Button title="Написать в поддержку" variant="secondary" icon={<Ionicons name="paper-plane-outline" size={18} color={colors.text} />} onPress={() => contactSupport().catch(() => undefined)} />
      ) : null}
      {order.status === 'awaiting_confirmation' ? (
        <Text tone="muted" style={styles.sub}>
          {direct
            ? 'Магазин проверяет перевод и подтвердит заказ. Если ответа долго нет, напишите магазину.'
            : 'Мы проверяем перевод. Обычно это занимает до 30 минут.'}
        </Text>
      ) : null}

      {error ? <Text tone="danger" style={styles.sub}>{error}</Text> : null}

      {order.status === 'created' && !expired ? (
        <View style={styles.actions}>
          {direct ? (
            <Pressable onPress={pickReceipt} style={styles.receipt}>
              {receipt ? (
                <Image source={{ uri: receipt.uri }} style={styles.receiptThumb} contentFit="cover" />
              ) : (
                <Ionicons name="receipt-outline" size={28} color={colors.textMuted} />
              )}
              <View style={styles.receiptText}>
                <Text variant="label">{receipt ? 'Чек прикреплён' : 'Прикрепить чек'}</Text>
                <Text variant="caption" tone="muted">{receipt ? 'Нажмите, чтобы заменить' : 'Скриншот перевода из банка'}</Text>
              </View>
            </Pressable>
          ) : null}
          <Button title={direct ? 'Я оплатил, отправить чек' : 'Я оплатил'} onPress={() => run('claim')} loading={busy === 'claim'} />
          <Button title="Отменить заказ" variant="ghost" onPress={() => run('cancel')} loading={busy === 'cancel'} />
        </View>
      ) : null}

      {order.seller && !['created', 'awaiting_confirmation', 'cancelled', 'refunded'].includes(order.status) ? (
        <View style={styles.shop}>
          <Text variant="heading">{order.delivery_type === 'pickup' ? 'Где забрать' : 'Продавец'}</Text>
          {order.seller.name ? (
            <View style={styles.shopLine}>
              <Ionicons name="storefront-outline" size={18} color={colors.textMuted} />
              <Text style={styles.shopText}>{order.seller.name}</Text>
            </View>
          ) : null}
          {order.seller.address ? (
            <Pressable style={styles.shopLine} onPress={() => open2gis(order.seller!.address, order.seller!.map_url)}>
              <Ionicons name="location-outline" size={18} color={colors.textMuted} />
              <Text style={styles.shopText}>{order.seller.address}</Text>
              <Text variant="label" tone="accent">Карта</Text>
            </Pressable>
          ) : null}
          {order.seller.contact_whatsapp ? (
            <View style={styles.shopLine}>
              <Ionicons name="call-outline" size={18} color={colors.textMuted} />
              <Text style={styles.shopText} selectable>{order.seller.contact_whatsapp}</Text>
            </View>
          ) : null}
          {!order.seller.address && !order.seller.contact_whatsapp && !order.seller.contact_telegram ? (
            <Text variant="caption" tone="muted">Продавец пока не указал адрес и телефон. Мы напомним ему, а вы можете написать в поддержку.</Text>
          ) : null}
        </View>
      ) : null}

      {order.status !== 'cancelled' && order.status !== 'refunded' ? (
        <SellerContact
          whatsapp={order.seller?.contact_whatsapp}
          telegram={order.seller?.contact_telegram}
          orderNumber={order.number}
          message={`Здравствуйте! Пишу по заказу №${order.number}${order.listing?.title ? ` «${order.listing.title}»` : ''}.`}
        />
      ) : null}

      <View style={styles.summary}>
        <Line label="Букет" value={formatMoney(order.item_price_minor)} />
        {order.delivery_price_minor ? <Line label="Доставка" value={formatMoney(order.delivery_price_minor)} /> : null}
        <Line label="Получение" value={order.delivery_type === 'pickup' ? 'Самовывоз' : 'Доставка'} />
        {order.delivery_at ? <Line label="Когда" value={formatSlot(order.delivery_at)} /> : null}
        {order.card_note ? <Line label="Открытка" value={order.card_note} /> : null}
      </View>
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
  centerText: { textAlign: 'center' },
  top: { alignItems: 'flex-start', marginBottom: space.md },
  sub: { marginTop: space.sm },
  bouquet: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  bouquetPhoto: { width: 72, height: 72, borderRadius: radius.md, overflow: 'hidden' },
  bouquetEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  shop: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  shopLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  shopText: { flex: 1 },
  payBox: { marginTop: space.xl, backgroundColor: colors.paper, borderRadius: radius.xl, padding: space.xl, gap: space.md },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  qr: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: '#fff' },
  chips: { gap: space.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.paperMuted },
  chipOn: { borderColor: colors.accent },
  qrEmpty: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  actions: { marginTop: space.xl, gap: space.sm },
  receipt: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  receiptThumb: { width: 48, height: 48, borderRadius: radius.md },
  receiptText: { flex: 1, gap: 2 },
  cta: { marginTop: space.xl },
  summary: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.lg },
  lineValue: { flexShrink: 1, textAlign: 'right' },
}));
