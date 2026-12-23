import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { Button, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { chatOrderMessage, getChatOrder } from '@/lib/chat-order';
import { openContact, telegramUrl, whatsappUrl } from '@/lib/contact';
import { formatMoney } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { formatSlot } from '@/lib/orders';
import { makeStyles, useColors } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';

/** The shop has no payment details in Flava: the buyer screenshots this screen and sends the shop a ready message. */
export default function ChatOrderScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order] = useState(() => getChatOrder(id!));
  const [copied, setCopied] = useState(false);

  // Opened by a direct link or after a page reload: the details were only in memory, so fill them in again.
  if (!order) return <Redirect href={{ pathname: '/checkout/[id]', params: { id: id! } }} />;

  const message = chatOrderMessage(order);
  const wa = whatsappUrl(order.shop.whatsapp, message);
  const tg = telegramUrl(order.shop.telegram, message);
  const r = order.recipient;
  const open = (channel: 'whatsapp' | 'telegram', url: string) => {
    track('seller_contact', { channel, listing_id: order.listing.id, source: 'chat_order' });
    openContact(url);
  };
  const copy = async () => {
    await Clipboard.setStringAsync(message);
    setCopied(true);
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Заказ через чат')}</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.photo}>
            <BouquetPhoto card={order.listing} />
          </View>
          <View style={styles.info}>
            <View style={styles.titleRow}>
              <View style={styles.fill}>
                <Text variant="heading" numberOfLines={2}>{order.listing.title}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>{order.shop.name}</Text>
              </View>
              <Text variant="title" style={styles.price}>{formatMoney(order.priceMinor + order.deliveryMinor)}</Text>
            </View>
            {order.deliveryMinor ? (
              <Text variant="caption" tone="muted">
                {t('Букет')} {formatMoney(order.priceMinor)} + {t('Доставка').toLowerCase()} {formatMoney(order.deliveryMinor)}
              </Text>
            ) : null}
          </View>
        </View>

        {wa || tg ? (
          <>
            <Text variant="heading" style={styles.section}>{t('Как заказать')}</Text>
            <Text tone="muted">{t('Магазин пока принимает оплату не в Flava, а напрямую. Букет ещё не забронирован: его подтвердит магазин.')}</Text>
            <View style={styles.steps}>
              <Step n={1} text={t('Сделайте скриншот этого экрана')} />
              <Step n={2} text={t('Откройте чат: сообщение с заказом уже написано, отправьте его')} />
              <Step n={3} text={t('Прикрепите скриншот. Магазин ответит, есть ли букет и как оплатить')} />
            </View>
          </>
        ) : (
          <Text style={styles.section}>{t('Контакты магазина не указаны. Попробуйте другой букет.')}</Text>
        )}

        {wa || tg ? (
          <>
            <Text variant="heading" style={styles.section}>{t('Что увидит магазин')}</Text>
            <View style={styles.details}>
              <Row label={t('Как получить')} value={order.delivery === 'pickup' ? t('Самовывоз') : t('Доставка')} />
              <Row label={t('Когда')} value={order.deliveryAt ? formatSlot(order.deliveryAt) : t('Как можно скорее')} />
              {r ? <Row label={t('Получатель')} value={r.name} /> : null}
              {r && !r.hidden ? <Row label={t('Телефон получателя')} value={r.phone} /> : null}
              {r && !r.hidden ? <Row label={t('Адрес')} value={r.address} /> : null}
              {order.address ? <Row label={t('Адрес')} value={order.address} /> : null}
              {r && order.surprise ? <Row label={t('Сюрприз')} value={t('Не говорить, что внутри')} /> : null}
              {r && order.anonymous ? <Row label={t('Анонимно')} value={t('Не показывать имя дарителя')} /> : null}
              {order.cardNote.trim() ? <Row label={t('Текст открытки')} value={order.cardNote.trim()} /> : null}
              {order.comment.trim() ? <Row label={t('Комментарий магазину')} value={order.comment.trim()} /> : null}
              {order.buyerName ? <Row label={t('Ваше имя')} value={order.buyerName} /> : null}
            </View>
            {r?.hidden ? (
              <View style={styles.hidden}>
                <Ionicons name="lock-closed" size={16} color={colors.brand} />
                <Text variant="caption" style={styles.fill}>
                  {t('Адрес и телефон скрыты. В сообщении их нет: магазин запросит их у Flava.')}
                </Text>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={copy} style={styles.copy} hitSlop={6}>
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.textMuted} />
              <Text variant="label" tone="muted">{copied ? t('Сообщение скопировано') : t('Скопировать сообщение')}</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
      {wa || tg ? (
        <View style={styles.footer}>
          {wa ? (
            <Button
              title={t('Написать в WhatsApp')}
              icon={<Ionicons name="logo-whatsapp" size={20} color={colors.accentText} />}
              onPress={() => open('whatsapp', wa)}
            />
          ) : null}
          {tg ? (
            <Button
              title={t('Написать в Telegram')}
              variant={wa ? 'secondary' : 'primary'}
              icon={<Ionicons name="paper-plane" size={18} color={wa ? '#29A9EB' : colors.accentText} />}
              onPress={() => open('telegram', tg)}
            />
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.step}>
      <View style={styles.num}>
        <Text variant="label" tone="accent">{n}</Text>
      </View>
      <Text style={styles.fill}>{text}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text variant="caption" tone="muted" style={styles.rowLabel}>{label}</Text>
      <Text variant="label" style={styles.fill}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
  card: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  photo: { height: 230 },
  info: { padding: 14, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  price: { fontSize: 22, letterSpacing: -0.8 },
  section: { marginTop: space.lg, marginBottom: space.xs },
  steps: { marginTop: space.md, gap: 12 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  details: { marginTop: space.xs, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 7 },
  rowLabel: { width: 112, lineHeight: 18 },
  hidden: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.md, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12 },
  copy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.lg, minHeight: 32 },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, gap: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
}));
