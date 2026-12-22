import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { SellerContact } from '@/components/seller-contact';
import { Button, Screen, Text } from '@/components/ui';
import { contactSupport } from '@/lib/support';
import { track } from '@/lib/analytics';
import { formatMoney } from '@/lib/format';
import { photoUrl } from '@/lib/listings';
import { open2gis } from '@/lib/maps';
import { cancelOrder, claimPayment, extendOrderHold, fetchOrder, formatSlot, getPayment, type Order, orderPhoto, type Payment, qrUrl, statusLabel } from '@/lib/orders';
import { orderPaymentOptions, type PaymentOption, type PickedImage, privateImageUrl, uploadReceipt } from '@/lib/payments';
import { handwriting, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { locale, t, useT } from '@/lib/i18n';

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
  const t = useT();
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
        <Text variant="heading">{t('Заказ не найден')}</Text>
        <Button title={t('К заказам')} variant="secondary" onPress={() => router.replace('/orders')} style={styles.cta} />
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
          setError(t('Прикрепите скриншот или фото чека, чтобы магазин быстрее нашёл перевод.'));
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
      setError(kind === 'claim' ? t('Время брони истекло или заказ уже изменился.') : kind === 'extend' ? t('Букет уже забронировал другой покупатель.') : t('Не получилось отменить заказ.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable accessibilityLabel={t('К заказам')} onPress={() => router.replace('/orders')} style={styles.round}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="label" style={styles.topTitle}>{t('Заказ')} № {order.number}</Text>
        <Pressable accessibilityLabel={t('Помощь')} onPress={() => contactSupport().catch(() => undefined)} style={styles.round}>
          <Ionicons name="help-circle-outline" size={22} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.statusRow}>
        <Text variant="title" style={styles.statusText}>{statusLabel[order.status]}</Text>
        {order.status === 'completed' ? (
          <Ionicons name="shield-checkmark-outline" size={24} color={colors.text} />
        ) : TRACK_INDEX[order.status] !== undefined ? (
          <Ionicons name={order.delivery_type === 'pickup' ? 'storefront-outline' : 'car-outline'} size={24} color={colors.text} />
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Открыть букет')}
        onPress={() => order.listing && router.push({ pathname: '/listing/[id]', params: { id: order.listing.id } })}
        style={({ pressed }) => [styles.bouquet, pressed && { opacity: 0.85 }]}>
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
          <Text variant="caption" tone="faint">
            {t('Оформлен {date} в {time}', { date: new Date(order.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }), time: new Date(order.created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
      {order.seller?.name ? (
        // Which shop the order was from, even for cancelled ones; opens its storefront.
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${t('Магазин')} ${order.seller.name}`}
          onPress={() => router.push({ pathname: '/seller/[id]', params: { id: order.seller!.id } })}
          style={({ pressed }) => [styles.shopRow, pressed && { opacity: 0.85 }]}>
          <Ionicons name="storefront-outline" size={20} color={colors.brand} />
          <View style={styles.receiptText}>
            <Text variant="caption" tone="muted">{t('Магазин')}</Text>
            <Text variant="label" numberOfLines={1}>{order.seller.name}</Text>
          </View>
          <Text variant="caption" tone="muted">{t('Витрина')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}

      {order.status === 'created' && !expired ? (
        <View style={styles.payBox}>
          {timer ? (
            <View style={styles.payTop}>
              <Text variant="label" tone="dark">{t('Бронь действует')}</Text>
              <Text variant="label" tone="accent">{timer.text}</Text>
            </View>
          ) : null}
          <View style={styles.amountRow}>
            <Text variant="heading" tone="dark">{t('К оплате')}</Text>
            <Text variant="title" tone="dark">{formatMoney(order.total_minor)}</Text>
          </View>
          {direct && payment?.seller_name ? (
            <Text tone="darkMuted" style={styles.centerText}>{t('Перевод напрямую магазину «{name}»', { name: payment.seller_name })}</Text>
          ) : null}
          {direct && options.length > 1 ? (
            <View style={styles.chips}>
              <Text variant="caption" tone="darkMuted" style={styles.centerText}>{t('Выберите банк, в который удобнее перевести')}</Text>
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
                {direct && shown?.account ? t('Переведите по реквизитам ниже.') : t('QR-код не загружен. Напишите продавцу.')}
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
            {t('В комментарии к переводу укажите:')} {payment?.reference ?? `Flava ${order.number}`}
          </Text>
        </View>
      ) : null}

      {expired ? (
        <Text tone="danger" style={styles.sub}>
          {t('Время брони истекло. Если букет ещё свободен, забронируйте его снова. Если вы уже перевели деньги, напишите {who}.', { who: direct ? t('магазину') : t('в поддержку') })}
        </Text>
      ) : null}
      {expired ? (
        <Button title={t('Забронировать снова')} onPress={() => run('extend')} loading={busy === 'extend'} style={styles.cta} />
      ) : null}
      {expired && !direct ? (
        <Button title={t('Написать в поддержку')} variant="secondary" icon={<Ionicons name="paper-plane-outline" size={18} color={colors.text} />} onPress={() => contactSupport().catch(() => undefined)} />
      ) : null}
      {order.status === 'awaiting_confirmation' ? (
        <Text tone="muted" style={styles.sub}>
          {direct
            ? t('Магазин проверяет перевод и подтвердит заказ. Если ответа долго нет, напишите магазину.')
            : t('Мы проверяем перевод. Обычно это занимает до 30 минут.')}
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
                <Text variant="label">{receipt ? t('Чек прикреплён') : t('Прикрепить чек')}</Text>
                <Text variant="caption" tone="muted">{receipt ? t('Нажмите, чтобы заменить') : t('Скриншот перевода из банка')}</Text>
              </View>
            </Pressable>
          ) : null}
          <Button title={direct ? t('Я оплатил, отправить чек') : t('Я оплатил')} onPress={() => run('claim')} loading={busy === 'claim'} />
          <Button title={t('Отменить заказ')} variant="ghost" onPress={() => run('cancel')} loading={busy === 'cancel'} />
        </View>
      ) : null}

      {order.seller && !['created', 'awaiting_confirmation', 'cancelled', 'refunded'].includes(order.status) ? (
        <View style={styles.shop}>
          <Text variant="heading">{order.delivery_type === 'pickup' ? t('Где забрать') : t('Продавец')}</Text>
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
              <Text variant="label" tone="accent">{t('Карта')}</Text>
            </Pressable>
          ) : null}
          {order.seller.contact_whatsapp ? (
            <View style={styles.shopLine}>
              <Ionicons name="call-outline" size={18} color={colors.textMuted} />
              <Text style={styles.shopText} selectable>{order.seller.contact_whatsapp}</Text>
            </View>
          ) : null}
          {!order.seller.address && !order.seller.contact_whatsapp && !order.seller.contact_telegram ? (
            <Text variant="caption" tone="muted">{t('Продавец пока не указал адрес и телефон. Мы напомним ему, а вы можете написать в поддержку.')}</Text>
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

      {TRACK_INDEX[order.status] !== undefined ? <StatusPath order={order} /> : null}

      {order.card_note ? (
        <View style={styles.postcard}>
          <Text style={styles.postcardText}>{order.card_note}</Text>
        </View>
      ) : null}

      <View style={styles.summary}>
        <Line label={t('Букет')} value={formatMoney(order.item_price_minor)} />
        {order.delivery_price_minor ? <Line label={t('Доставка')} value={formatMoney(order.delivery_price_minor)} /> : null}
        <Line label={t('Получение')} value={order.delivery_type === 'pickup' ? t('Самовывоз') : t('Доставка')} />
        {order.delivery_at ? <Line label={t('Когда')} value={formatSlot(order.delivery_at)} /> : null}
      </View>
    </Screen>
  );
}

const TRACK_INDEX: Partial<Record<Order['status'], number>> = {
  paid: 0,
  accepted: 1,
  in_delivery: 2,
  ready_for_pickup: 2,
  completed: 3,
};

function StatusPath({ order }: { order: Order }) {
  const styles = useStyles();
  const at = TRACK_INDEX[order.status] ?? -1;
  const steps = [t('Оплачен'), t('Собирают букет'), order.delivery_type === 'pickup' ? t('Готов к самовывозу') : t('В пути'), t('Получен')];
  return (
    <View style={styles.track}>
      {steps.map((step, i) => {
        const done = i <= at;
        return (
          <View key={step} style={styles.trackStep}>
            {i < steps.length - 1 ? <View style={[styles.trackLine, i < at && styles.trackLineDone]} /> : null}
            <View style={[styles.trackDot, done && styles.trackDotDone]}>
              {done ? (
                <Ionicons name="checkmark" size={15} color="#FFFFFF" />
              ) : (
                <Text variant="caption" tone="faint">{i + 1}</Text>
              )}
            </View>
            <Text tone={done ? undefined : 'faint'} style={styles.trackLabel}>{step}</Text>
          </View>
        );
      })}
    </View>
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
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginTop: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  topTitle: { flex: 1, textAlign: 'center' },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statusText: { flex: 1 },
  payTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { marginTop: space.xl },
  trackStep: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 45 },
  trackLine: { position: 'absolute', left: 13, top: 34, width: 1, height: 24, backgroundColor: colors.border },
  trackLineDone: { backgroundColor: colors.accent, opacity: 0.5 },
  trackDot: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  trackDotDone: { backgroundColor: colors.accent },
  trackLabel: { flex: 1 },
  postcard: { marginTop: space.lg, paddingVertical: 19, paddingHorizontal: 12, borderRadius: 17, backgroundColor: colors.accentSoft },
  postcardText: { fontFamily: handwriting, fontSize: 23, lineHeight: 27, textAlign: 'center' },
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
