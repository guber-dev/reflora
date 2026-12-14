import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { SellerContact } from '@/components/seller-contact';
import { Button, backButtonStyle, Chip, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { formatMoney } from '@/lib/format';
import { fetchListing, type ListingCard } from '@/lib/listings';
import { addAddress, bishkekDay, createOrder, DELIVERY_SLOTS, myAddresses, orderErrorText, slotTime } from '@/lib/orders';
import { getGiftContext, giftErrorText, myGiftContacts, saveGiftContact, setGiftContext, setOrderGift, type GiftContact } from '@/lib/gifts';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type Address = { id: string; label: string; address_line: string };

export default function CheckoutScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading } = useAuth();
  const [card, setCard] = useState<ListingCard | null>(null);
  const [mode, setMode] = useState<'pickup' | 'delivery_buyer'>('pickup');
  // Gift: deliver to another person (a saved contact, a new one, or the owner of a shared wishlist whose address stays hidden).
  const giftCtx = getGiftContext();
  const [gift, setGift] = useState(!!giftCtx);
  const [contacts, setContacts] = useState<GiftContact[]>([]);
  const [contactId, setContactId] = useState<string | null>(null);
  const [fromWishlist, setFromWishlist] = useState(!!giftCtx);
  const [gName, setGName] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [gAddress, setGAddress] = useState('');
  const [saveContact, setSaveContact] = useState(true);
  const [surprise, setSurprise] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [newLine, setNewLine] = useState('');
  const [cardNote, setCardNote] = useState('');
  const [comment, setComment] = useState('');
  /** null = as soon as possible; otherwise day offset (0 today) and the slot's start hour in Bishkek. */
  const [when, setWhen] = useState<{ day: number; hour: number } | null>(null);
  const [busy, setBusy] = useState(false);
  // Slots are filtered against the time the screen opened; the final check happens when the order is sent.
  const [openedAt] = useState(() => Date.now());
  const pickDeliveryAt = () => (when && slotTime(when.day, when.hour).getTime() > Date.now() ? slotTime(when.day, when.hour) : null);
  const [error, setError] = useState<string | null>(null);
  // The shop has not added its own QR yet: the buyer arranges payment in a chat with the shop.
  const [chatShop, setChatShop] = useState<{ name: string; whatsapp: string | null; telegram: string | null } | null>(null);

  useEffect(() => {
    if (authLoading) return; // wait for the stored session before deciding the user is signed out
    if (!session) {
      router.replace('/auth');
      return;
    }
    fetchListing(id!).then((c) => {
      setCard(c);
      if (c && !c.pickup_available && c.delivery_available) setMode('delivery_buyer');
    });
    myGiftContacts().then(setContacts).catch(() => undefined);
    myAddresses().then((a) => {
      setAddresses(a);
      if (a[0]) setAddressId(a[0].id);
    });
  }, [id, session, authLoading]);

  if (!card) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const delivery = gift || mode === 'delivery_buyer' ? card.delivery_price_minor : 0;
  const total = card.price_minor + delivery;
  const needsNewAddress = !gift && mode === 'delivery_buyer' && !addressId;

  async function submit() {
    setError(null);
    if (needsNewAddress && newLine.trim().length < 5) {
      setError('Укажите адрес: улица, дом, квартира');
      return;
    }
    if (gift && !(fromWishlist && giftCtx)) {
      if (!gName.trim()) return setError('Укажите имя получателя');
      if (gAddress.trim().length < 5) return setError('Укажите адрес получателя: улица, дом, квартира');
    }
    setBusy(true);
    try {
      if (gift) {
        const order = await createOrder({ listing: card!.id, deliveryType: 'delivery_gift', address: null, cardNote, comment, deliveryAt: pickDeliveryAt() });
        try {
          await setOrderGift({
            order,
            name: gName.trim(),
            phone: gPhone.trim(),
            address: gAddress.trim(),
            wishlistCode: fromWishlist && giftCtx ? giftCtx.code : null,
            surprise,
            anonymous,
          });
        } catch (e) {
          // the bouquet must not stay reserved without an address
          await supabase.rpc('cancel_order', { p_order: order, p_reason: 'gift recipient failed' });
          throw e;
        }
        if (!(fromWishlist && giftCtx) && saveContact && !contacts.some((c) => c.name === gName.trim() && c.address_line === gAddress.trim())) {
          await saveGiftContact({ name: gName, phone: gPhone, address_line: gAddress }).catch(() => undefined);
        }
        track('order_created', { listing_id: card!.id, delivery: 'gift', total_minor: total, wishlist: !!(fromWishlist && giftCtx) });
        setGiftContext(null);
        router.replace({ pathname: '/order/[id]', params: { id: order } });
        return;
      }
      let address = mode === 'delivery_buyer' ? addressId : null;
      if (mode === 'delivery_buyer' && !address) address = await addAddress(newLine.trim(), null, null);
      const order = await createOrder({ listing: card!.id, deliveryType: mode, address, cardNote, comment, deliveryAt: pickDeliveryAt() });
      track('order_created', { listing_id: card!.id, delivery: mode, total_minor: total });
      router.replace({ pathname: '/order/[id]', params: { id: order } });
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '');
      if (m.includes('seller payment details')) {
        const { data } = await supabase.from('sellers').select('name, contact_whatsapp, contact_telegram').eq('id', card!.seller_id).maybeSingle();
        track('order_chat_fallback', { listing_id: card!.id });
        setChatShop({ name: data?.name ?? card!.seller_name, whatsapp: data?.contact_whatsapp ?? null, telegram: data?.contact_telegram ?? null });
      } else {
        setError(giftErrorText(e) ?? orderErrorText(e));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={() => router.back()} style={backButtonStyle} />
      </View>
      <Text variant="title">Оформление</Text>

      <View style={styles.item}>
        <View style={styles.thumb}>
          <BouquetPhoto card={card} />
        </View>
        <View style={styles.itemText}>
          <Text variant="heading" numberOfLines={2}>{card.title}</Text>
          <Text tone="muted">{formatMoney(card.price_minor)}</Text>
        </View>
      </View>

      {card.delivery_available ? (
        <>
          <Text variant="label" tone="muted" style={styles.section}>Кому</Text>
          <View style={styles.row}>
            <Chip label="Себе" selected={!gift} onPress={() => setGift(false)} />
            <Chip label="В подарок" selected={gift} onPress={() => setGift(true)} />
          </View>
        </>
      ) : null}
      {gift ? (
        <View style={styles.block}>
          {giftCtx ? (
            <View style={styles.row}>
              <Chip label={`${giftCtx.ownerName} (из вишлиста)`} selected={fromWishlist} onPress={() => setFromWishlist(true)} />
              <Chip label="Другой получатель" selected={!fromWishlist} onPress={() => setFromWishlist(false)} />
            </View>
          ) : null}
          {fromWishlist && giftCtx ? (
            <Text tone="muted">
              Доставим {giftCtx.ownerName} по адресу из вишлиста. Адрес вы не увидите: он скрыт и известен только магазину.
            </Text>
          ) : (
            <>
              {contacts.length ? (
                <View style={styles.row}>
                  {contacts.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      selected={contactId === c.id}
                      onPress={() => {
                        setContactId(c.id);
                        setGName(c.name);
                        setGPhone(c.phone ?? '');
                        setGAddress(c.address_line ?? '');
                      }}
                    />
                  ))}
                  <Chip
                    label="Новый"
                    selected={!contactId}
                    onPress={() => {
                      setContactId(null);
                      setGName('');
                      setGPhone('');
                      setGAddress('');
                    }}
                  />
                </View>
              ) : null}
              <Input label="Кому (имя)" value={gName} onChangeText={setGName} placeholder="Мама, Айгерим…" />
              <Input label="Телефон получателя" value={gPhone} onChangeText={setGPhone} keyboardType="phone-pad" placeholder="курьер позвонит перед доставкой" />
              <Input label="Адрес получателя" value={gAddress} onChangeText={setGAddress} placeholder="ул. Киевская 95, кв. 12" />
              {!contactId ? <Chip label={saveContact ? '✓ Запомнить получателя' : 'Запомнить получателя'} selected={saveContact} onPress={() => setSaveContact((v) => !v)} /> : null}
            </>
          )}
          <View style={styles.row}>
            <Chip label={surprise ? '✓ Сюрприз (не говорить, что внутри)' : 'Сюрприз (не говорить, что внутри)'} selected={surprise} onPress={() => setSurprise((v) => !v)} />
            <Chip label={anonymous ? '✓ Анонимно' : 'Анонимно'} selected={anonymous} onPress={() => setAnonymous((v) => !v)} />
          </View>
          <Text variant="caption" tone="faint">
            Получатель увидит в приложении, когда букет в пути. Если включено «Анонимно», имя дарителя не показываем.
          </Text>
        </View>
      ) : null}

      {gift ? null : <Text variant="label" tone="muted" style={styles.section}>Как получить</Text>}
      <View style={[styles.row, gift && { display: 'none' }]}>
        {card.pickup_available ? <Chip label="Самовывоз" selected={mode === 'pickup'} onPress={() => setMode('pickup')} /> : null}
        {card.delivery_available ? (
          <Chip label={`Доставка ${delivery || card.delivery_price_minor ? formatMoney(card.delivery_price_minor) : ''}`.trim()} selected={mode === 'delivery_buyer'} onPress={() => setMode('delivery_buyer')} />
        ) : null}
      </View>
      {gift ? null : mode === 'pickup' ? (
        <Text tone="muted" style={styles.hint}>
          Адрес самовывоза пришлём после подтверждения оплаты.
        </Text>
      ) : (
        <View style={styles.block}>
          {addresses.map((a) => (
            <Chip key={a.id} label={a.label ? `${a.label} · ${a.address_line}` : a.address_line} selected={addressId === a.id} onPress={() => setAddressId(a.id)} />
          ))}
          {addresses.length ? <Chip label="Новый адрес" selected={!addressId} onPress={() => setAddressId(null)} /> : null}
          {!addressId ? (
            <Input label="Адрес доставки" value={newLine} onChangeText={setNewLine} placeholder="ул. Киевская 95, кв. 12" />
          ) : null}
        </View>
      )}

      <Text variant="label" tone="muted" style={styles.section}>{mode === 'pickup' && !gift ? 'Когда заберёте' : 'Когда доставить'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow}>
        <Chip label="Как можно скорее" selected={!when} onPress={() => setWhen(null)} />
        {[0, 1, 2, 3, 4, 5, 6].map((d) => (
          <Chip
            key={d}
            label={dayLabel(d)}
            selected={when?.day === d}
            onPress={() => setWhen({ day: d, hour: firstSlot(d, openedAt) ?? DELIVERY_SLOTS[0] })}
          />
        ))}
      </ScrollView>
      {when ? (
        <View style={[styles.row, styles.slots]}>
          {DELIVERY_SLOTS.filter((h) => slotTime(when.day, h).getTime() > openedAt + 3600_000).map((h) => (
            <Chip key={h} label={`${h}:00–${h + 2}:00`} selected={when.hour === h} onPress={() => setWhen({ day: when.day, hour: h })} />
          ))}
          {firstSlot(when.day, openedAt) === null ? <Text tone="muted">На сегодня время закончилось, выбери другой день</Text> : null}
        </View>
      ) : null}

      <View style={styles.block}>
        <Input label="Текст открытки (необязательно)" value={cardNote} onChangeText={setCardNote} maxLength={300} multiline />
        <Input label="Комментарий продавцу (необязательно)" value={comment} onChangeText={setComment} maxLength={500} multiline />
      </View>

      <View style={styles.summary}>
        <Line label="Букет" value={formatMoney(card.price_minor)} />
        {delivery ? <Line label="Доставка" value={formatMoney(delivery)} /> : null}
        <Line label="Итого" value={formatMoney(total)} bold />
      </View>

      {error ? <Text tone="danger" style={styles.hint}>{error}</Text> : null}
      {chatShop ? (
        <View>
          <Text variant="heading" style={styles.hint}>Закажите через чат с магазином</Text>
          <Text tone="muted" style={styles.hint}>
            У магазина «{chatShop.name}» пока нет QR для оплаты в Flava. Напишите ему: он подтвердит букет, время и способ оплаты.
          </Text>
          {chatShop.whatsapp || chatShop.telegram ? (
            <SellerContact
              whatsapp={chatShop.whatsapp}
              telegram={chatShop.telegram}
              message={`Здравствуйте! Хочу заказать «${card.title}» за ${formatMoney(total)} (нашёл(а) в Flava).`}
            />
          ) : (
            <Text tone="muted" style={styles.hint}>Контакты магазина не указаны. Попробуйте другой букет.</Text>
          )}
        </View>
      ) : (
        <Button title="Перейти к оплате" onPress={submit} loading={busy} style={styles.cta} />
      )}
      <Text variant="caption" tone="faint" style={styles.legal}>
        Букет закрепляется за вами только после перехода к оплате и на короткое время, таймер покажем на следующем шаге. Оплата — переводом магазину по его QR-коду. После перевода прикрепите чек, магазин подтвердит заказ.
      </Text>
    </Screen>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Text tone={bold ? 'default' : 'muted'} variant={bold ? 'heading' : 'body'}>{label}</Text>
      <Text variant={bold ? 'heading' : 'body'}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { alignItems: 'flex-start', marginBottom: space.md },
  item: { flexDirection: 'row', gap: space.md, marginTop: space.lg, alignItems: 'center' },
  thumb: { width: 72, height: 88, borderRadius: radius.md, overflow: 'hidden' },
  itemText: { flex: 1, gap: 2 },
  section: { marginTop: space.xl, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hrow: { flexDirection: 'row', gap: space.sm },
  slots: { marginTop: space.sm },
  block: { gap: space.md, marginTop: space.lg },
  hint: { marginTop: space.md },
  summary: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  cta: { marginTop: space.xl },
  legal: { marginTop: space.md, textAlign: 'center' },
}));

/** First slot of the day that starts at least an hour from now, or null. */
function firstSlot(day: number, now: number): number | null {
  return DELIVERY_SLOTS.find((h) => slotTime(day, h).getTime() > now + 3600_000) ?? null;
}

function dayLabel(offset: number) {
  if (offset === 0) return 'Сегодня';
  if (offset === 1) return 'Завтра';
  const { y, m, d } = bishkekDay(offset);
  return new Date(Date.UTC(y, m, d)).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
