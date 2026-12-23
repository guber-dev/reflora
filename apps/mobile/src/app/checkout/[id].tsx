import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { BouquetPhoto } from '@/components/bouquet-photo';
import { ChoiceRow, placeIcon } from '@/components/choice-row';
import { PhoneInput, phoneValid, phoneValue } from '@/components/phone-input';
import { ShopLocation } from '@/components/shop-location';
import { Toggle } from '@/components/toggle';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { setChatOrder } from '@/lib/chat-order';
import { supabase } from '@/lib/supabase';
import { formatMoney } from '@/lib/format';
import { fetchListing, type ListingCard } from '@/lib/listings';
import { addAddress, bishkekDay, createOrder, DELIVERY_SLOTS, myAddresses, orderErrorText, slotTime } from '@/lib/orders';
import { contactAvatars, getGiftContext, giftErrorText, myGiftContacts, saveGiftContact, setGiftContext, setOrderGift, sharedWishlist, type GiftContact } from '@/lib/gifts';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { locale, t, useT } from '@/lib/i18n';

type Address = { id: string; label: string; address_line: string };

export default function CheckoutScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile, loading: authLoading } = useAuth();
  const [card, setCard] = useState<ListingCard | null>(null);
  const [mode, setMode] = useState<'pickup' | 'delivery_buyer'>('pickup');
  // Gift: deliver to another person (a saved contact, a new one, or the owner of a shared wishlist whose address stays hidden).
  const giftCtx = getGiftContext();
  const [gift, setGift] = useState(!!giftCtx);
  const [contacts, setContacts] = useState<GiftContact[]>([]);
  const [contactId, setContactId] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Record<string, string>>({});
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
  const [noteOpen, setNoteOpen] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  /** Shop address for pickup: shown right here (it is public on the shop page anyway). */
  const [shop, setShop] = useState<{ address: string | null; map_url: string | null } | null>(null);
  /** null = as soon as possible; otherwise day offset (0 today) and the slot's start hour in Bishkek. */
  const [when, setWhen] = useState<{ day: number; hour: number } | null>(null);
  const [busy, setBusy] = useState(false);
  // Slots are filtered against the time the screen opened; the final check happens when the order is sent.
  const [openedAt] = useState(() => Date.now());
  const pickDeliveryAt = () => (when && slotTime(when.day, when.hour).getTime() > Date.now() ? slotTime(when.day, when.hour) : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return; // wait for the stored session before deciding the user is signed out
    if (!session) {
      router.replace('/auth');
      return;
    }
    fetchListing(id!).then((c) => {
      setCard(c);
      if (c && !c.pickup_available && c.delivery_available) setMode('delivery_buyer');
      if (c && !c.is_anonymous) {
        supabase
          .from('sellers')
          .select('address, map_url')
          .eq('id', c.seller_id)
          .maybeSingle()
          .then(({ data }) => setShop((data as { address: string | null; map_url: string | null } | null) ?? null));
      }
    });
    myGiftContacts().then(setContacts).catch(() => undefined);
    contactAvatars().then(setAvatars).catch(() => undefined);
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

  const picked = contacts.find((c) => c.id === contactId) ?? null;
  /** Gift to a wishlist owner: opened from their link, or a contact saved from it. The address stays hidden. */
  const wishCode = gift ? (fromWishlist && giftCtx ? giftCtx.code : picked?.wishlist_code ?? null) : null;
  const delivery = gift || mode === 'delivery_buyer' ? card.delivery_price_minor : 0;
  const total = card.price_minor + delivery;
  const needsNewAddress = !gift && mode === 'delivery_buyer' && !addressId;
  /** A saved contact without a phone or an address: ask for the missing part right here and offer to save it. */
  const pickedNoPhone = !!picked && !wishCode && !phoneValid(picked.phone ?? '');
  const pickedNoAddress = !!picked && !wishCode && (picked.address_line ?? '').trim().length < 5;
  const pickedMissing = pickedNoPhone || pickedNoAddress;

  async function submit() {
    setError(null);
    if (needsNewAddress && newLine.trim().length < 5) {
      setError(t('Укажите адрес: улица, дом, квартира'));
      return;
    }
    if (gift && !wishCode) {
      if (!gName.trim()) return setError(t('Укажите имя получателя'));
      if (!phoneValid(gPhone)) return setError(t('Проверьте телефон получателя'));
      if (gAddress.trim().length < 5) return setError(t('Укажите адрес получателя: улица, дом, квартира'));
    }
    setBusy(true);
    try {
      if (gift) {
        const order = await createOrder({ listing: card!.id, deliveryType: 'delivery_gift', address: null, cardNote, comment, deliveryAt: pickDeliveryAt() });
        try {
          await setOrderGift({
            order,
            name: gName.trim(),
            phone: phoneValue(gPhone) ?? '',
            address: gAddress.trim(),
            wishlistCode: wishCode,
            surprise,
            anonymous,
          });
        } catch (e) {
          // the bouquet must not stay reserved without an address
          await supabase.rpc('cancel_order', { p_order: order, p_reason: 'gift recipient failed' });
          throw e;
        }
        if (!wishCode && saveContact) {
          if (picked) {
            // fill in what the saved contact was missing (phone, address), keep the rest as it was
            if (pickedMissing) {
              await saveGiftContact({
                id: picked.id,
                name: picked.name,
                phone: phoneValue(gPhone) ?? picked.phone,
                address_line: gAddress.trim() || picked.address_line,
                comment: picked.comment,
              }).catch(() => undefined);
            }
          } else if (!contacts.some((c) => c.name === gName.trim() && c.address_line === gAddress.trim())) {
            await saveGiftContact({ name: gName, phone: phoneValue(gPhone), address_line: gAddress }).catch(() => undefined);
          }
        }
        track('order_created', { listing_id: card!.id, delivery: 'gift', total_minor: total, wishlist: !!wishCode });
        setGiftContext(null);
        router.replace({ pathname: '/order/[id]', params: { id: order } });
        return;
      }
      let address = mode === 'delivery_buyer' ? addressId : null;
      if (mode === 'delivery_buyer' && !address) {
        address = await addAddress(newLine.trim(), null, null);
        // saved now: a second attempt must reuse it, not add the same address again
        setAddresses(await myAddresses());
        setAddressId(address);
      }
      const order = await createOrder({ listing: card!.id, deliveryType: mode, address, cardNote, comment, deliveryAt: pickDeliveryAt() });
      track('order_created', { listing_id: card!.id, delivery: mode, total_minor: total });
      router.replace({ pathname: '/order/[id]', params: { id: order } });
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '');
      if (m.includes('seller payment details')) {
        await openChatOrder().catch((err) => setError(giftErrorText(err) ?? orderErrorText(err)));
      } else {
        setError(giftErrorText(e) ?? orderErrorText(e));
      }
    } finally {
      setBusy(false);
    }
  }

  /** The shop has no payment details in Flava yet: the order is arranged in a chat, on its own screen with a ready message. */
  async function openChatOrder() {
    // The server checks this only for real orders; without an address the shop would have nowhere to deliver.
    if (wishCode) {
      const [wish] = await sharedWishlist(wishCode);
      if (wish && !wish.can_deliver) throw new Error('wishlist has no address');
    }
    const { data } = await supabase.from('sellers').select('name, contact_whatsapp, contact_telegram').eq('id', card!.seller_id).maybeSingle();
    track('order_chat_fallback', { listing_id: card!.id });
    setChatOrder({
      listing: { id: card!.id, title: card!.title, photos: card!.photos, tags: card!.tags },
      shop: { name: data?.name ?? card!.seller_name, whatsapp: data?.contact_whatsapp ?? null, telegram: data?.contact_telegram ?? null },
      priceMinor: card!.price_minor,
      deliveryMinor: delivery,
      delivery: gift ? 'gift' : mode === 'pickup' ? 'pickup' : 'self',
      buyerName: profile?.display_name ?? null,
      address: !gift && mode === 'delivery_buyer' ? (addresses.find((a) => a.id === addressId)?.address_line ?? newLine.trim()) : null,
      recipient: !gift
        ? null
        : wishCode
          ? { hidden: true, name: (fromWishlist && giftCtx ? giftCtx.ownerName : picked?.name) ?? '' }
          : { hidden: false, name: gName.trim(), phone: phoneValue(gPhone) ?? gPhone.trim(), address: gAddress.trim() },
      surprise,
      anonymous,
      deliveryAt: pickDeliveryAt()?.toISOString() ?? null,
      cardNote,
      comment,
    });
    router.push({ pathname: '/checkout/chat/[id]', params: { id: card!.id } });
  }

  const needsGiftForm = gift && !wishCode && !contactId;
  const pickedContact = picked;
  /** One avatar row (design kit 14 · checkout «Кому доставить?»): me, the wishlist owner, saved contacts, a new one. */
  const chooseSelf = () => {
    setGift(false);
    setFromWishlist(false);
    setContactId(null);
  };
  const chooseContact = (c: GiftContact) => {
    setGift(true);
    setFromWishlist(false);
    setContactId(c.id);
    setGName(c.name);
    setGPhone(c.phone ?? '');
    setGAddress(c.address_line ?? '');
  };
  const chooseNew = () => {
    setGift(true);
    setFromWishlist(false);
    setContactId(null);
    setGName('');
    setGPhone('');
    setGAddress('');
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Оформление')}</Text>
        <View style={styles.headSpacer} />
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.item}>
            <View style={styles.thumb}>
              <BouquetPhoto card={card} />
            </View>
            <View style={styles.itemText}>
              <Text variant="label" numberOfLines={2}>{card.title}</Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>{card.seller_name}</Text>
              <Text variant="label">{formatMoney(card.price_minor)}</Text>
            </View>
          </View>

          {card.delivery_available ? (
            <>
              <Text variant="label" tone="muted" style={styles.section}>{t('Кому доставить?')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
                <Person label={t('Мне')} active={!gift} onPress={chooseSelf}>
                  <Avatar path={profile?.avatar_path} name={profile?.display_name} size={54} />
                </Person>
                {giftCtx ? (
                  <Person label={giftCtx.ownerName} active={gift && fromWishlist} onPress={() => { setGift(true); setFromWishlist(true); setContactId(null); }}>
                    <Avatar name={giftCtx.ownerName} size={54} />
                  </Person>
                ) : null}
                {contacts.map((c) => (
                  <Person key={c.id} label={c.name} active={gift && !fromWishlist && contactId === c.id} onPress={() => chooseContact(c)}>
                    <Avatar path={avatars[c.id]} name={c.name} size={54} />
                  </Person>
                ))}
                <Person label={t('Новый')} active={gift && !fromWishlist && !contactId} onPress={chooseNew}>
                  <View style={styles.plus}>
                    <Ionicons name="add" size={26} color={colors.accent} />
                  </View>
                </Person>
              </ScrollView>
            </>
          ) : null}

          {gift ? (
            <View style={styles.card}>
              {wishCode ? (
                <View style={styles.hidden}>
                  <Ionicons name="lock-closed" size={16} color={colors.brand} />
                  <Text variant="caption" style={styles.fill}>
                    {t('Доставим {name} по адресу из вишлиста. Адрес вы не увидите: он известен только магазину.', { name: (fromWishlist && giftCtx ? giftCtx.ownerName : pickedContact?.name) ?? '' })}
                  </Text>
                </View>
              ) : (
                <>
                  {pickedContact && (!pickedNoPhone || !pickedNoAddress) ? (
                    <Text variant="caption" tone="muted" style={styles.known}>
                      {[pickedNoAddress ? null : pickedContact.address_line, pickedNoPhone ? null : pickedContact.phone].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                  {pickedContact && pickedMissing ? (
                    <View style={styles.form}>
                      <Text variant="caption" tone="muted">
                        {pickedNoPhone && pickedNoAddress
                          ? t('Для доставки нужны телефон и адрес получателя')
                          : pickedNoPhone
                            ? t('Для доставки нужен телефон получателя: магазин позвонит, если не найдёт адрес')
                            : t('Для доставки нужен адрес получателя')}
                      </Text>
                      {pickedNoPhone ? <PhoneInput label={t('Телефон получателя')} value={gPhone} onChange={setGPhone} /> : null}
                      {pickedNoAddress ? (
                        <Input label={t('Адрес получателя')} value={gAddress} onChangeText={setGAddress} placeholder={t('ул. Киевская 95, кв. 12')} />
                      ) : null}
                      <OptionRow title={t('Сохранить в близких')} sub={t('В следующий раз заполнится само')} value={saveContact} onChange={setSaveContact} />
                    </View>
                  ) : null}
                  {needsGiftForm ? (
                    <View style={styles.form}>
                      <Input label={t('Имя получателя')} value={gName} onChangeText={setGName} placeholder={t('Мама, Айгерим…')} />
                      <PhoneInput label={t('Телефон получателя')} value={gPhone} onChange={setGPhone} />
                      <Input label={t('Адрес получателя')} value={gAddress} onChangeText={setGAddress} placeholder={t('ул. Киевская 95, кв. 12')} />
                      <OptionRow title={t('Сохранить в близких')} sub={t('Появится в «Близких»')} value={saveContact} onChange={setSaveContact} />
                    </View>
                  ) : null}
                </>
              )}
              <OptionRow title={t('Сюрприз')} sub={t('Не говорить, что внутри')} value={surprise} onChange={setSurprise} />
              <OptionRow title={t('Анонимно')} sub={t('Не показывать имя дарителя')} value={anonymous} onChange={setAnonymous} />
            </View>
          ) : (
            <>
              <Text variant="label" tone="muted" style={styles.section}>{t('Как получить')}</Text>
              {card.pickup_available && card.delivery_available ? (
                <View style={styles.row}>
                  <Chip label={t('Самовывоз')} selected={mode === 'pickup'} onPress={() => setMode('pickup')} />
                  <Chip
                    label={`${t('Доставка')} ${card.delivery_price_minor ? formatMoney(card.delivery_price_minor) : t('бесплатно')}`}
                    selected={mode === 'delivery_buyer'}
                    onPress={() => setMode('delivery_buyer')}
                  />
                </View>
              ) : (
                <Text variant="caption" tone="muted">
                  {card.pickup_available ? t('Этот магазин отдаёт букет только самовывозом') : t('Только доставка')}
                </Text>
              )}
              {mode === 'pickup' ? (
                <View style={[styles.card, styles.cardGap]}>
                  {shop?.address || shop?.map_url ? (
                    <ShopLocation address={shop.address} mapUrl={shop.map_url} source="checkout" />
                  ) : (
                    <Text variant="caption" tone="muted">{t('Магазин не указал адрес. Покажем его в заказе, как только магазин добавит.')}</Text>
                  )}
                </View>
              ) : (
                <View style={[styles.card, styles.cardGap]}>
                  {addresses.map((a) => (
                    <ChoiceRow
                      key={a.id}
                      icon={placeIcon(a.label ?? '')}
                      title={a.label || a.address_line}
                      sub={a.label ? a.address_line : null}
                      active={addressId === a.id}
                      onPress={() => setAddressId(a.id)}
                    />
                  ))}
                  {addresses.length ? <ChoiceRow icon="add" title={t('Новый адрес')} active={!addressId} onPress={() => setAddressId(null)} /> : null}
                  {!addressId ? <Input value={newLine} onChangeText={setNewLine} placeholder={t('Улица, дом, квартира')} /> : null}
                </View>
              )}
            </>
          )}

          <Text variant="label" tone="muted" style={styles.section}>{mode === 'pickup' && !gift ? t('Когда заберёте') : t('Когда доставить')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow}>
            <Chip label={t('Как можно скорее')} selected={!when} onPress={() => setWhen(null)} />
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
              {firstSlot(when.day, openedAt) === null ? <Text tone="muted">{t('На сегодня время закончилось, выбери другой день')}</Text> : null}
            </View>
          ) : null}

          <View style={[styles.card, styles.extras]}>
            {noteOpen || cardNote ? (
              <Input label={t('Текст открытки')} value={cardNote} onChangeText={setCardNote} maxLength={300} multiline style={styles.small} autoFocus={noteOpen && !cardNote} />
            ) : (
              <ChoiceRow icon="mail-outline" title={t('Добавить открытку')} chevron onPress={() => setNoteOpen(true)} />
            )}
            {commentOpen || comment ? (
              <Input label={t('Комментарий магазину')} value={comment} onChangeText={setComment} maxLength={500} multiline style={styles.small} autoFocus={commentOpen && !comment} />
            ) : (
              <ChoiceRow icon="chatbubble-ellipses-outline" title={t('Комментарий магазину')} chevron onPress={() => setCommentOpen(true)} />
            )}
          </View>

          <View style={styles.summary}>
            <Line label={t('Букет')} value={formatMoney(card.price_minor)} />
            {delivery ? <Line label={t('Доставка')} value={formatMoney(delivery)} /> : null}
          </View>

          <Text variant="caption" tone="faint" style={styles.legal}>
            {t('Букет закрепляется за вами на короткое время после перехода к оплате. Оплата переводом магазину по его QR-коду, затем прикрепите чек.')}
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
          <View style={styles.footerRow}>
            <View>
              <Text variant="caption" tone="muted">{t('Итого')}</Text>
              <Text variant="heading">{formatMoney(total)}</Text>
            </View>
            <Button title={t('Перейти к оплате')} onPress={submit} loading={busy} style={styles.cta} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function OptionRow({ title, sub, value, onChange }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.option}>
      <View style={styles.optionText}>
        <Text variant="label">{title}</Text>
        {sub ? <Text variant="caption" tone="muted">{sub}</Text> : null}
      </View>
      <Toggle label={title} value={value} onChange={onChange} />
    </View>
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

/** Round avatar with a name under it; the chosen one gets a brand ring. */
function Person({ label, active, onPress, children }: { label: string; active: boolean; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={label} onPress={onPress} style={styles.person}>
      <View style={[styles.ring, active && styles.ringOn]}>{children}</View>
      <Text variant="caption" numberOfLines={1} style={[styles.personName, active && styles.personNameOn]}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  people: { gap: 12, paddingVertical: 2, paddingRight: 8 },
  person: { width: 64, alignItems: 'center', gap: 5 },
  ring: { borderRadius: 32, padding: 2, borderWidth: 2, borderColor: 'transparent' },
  ringOn: { borderColor: colors.brand },
  personName: { maxWidth: 64, textAlign: 'center', color: colors.textMuted },
  personNameOn: { color: colors.text, fontWeight: '600' },
  plus: { width: 54, height: 54, borderRadius: 27, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  hidden: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
  item: { flexDirection: 'row', gap: space.md, alignItems: 'center', padding: 10, borderRadius: radius.lg, backgroundColor: colors.surface },
  thumb: { width: 56, height: 68, borderRadius: radius.md, overflow: 'hidden' },
  itemText: { flex: 1, gap: 2 },
  section: { marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hrow: { flexDirection: 'row', gap: space.sm },
  slots: { marginTop: space.sm },
  card: { marginTop: space.md, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, gap: 2 },
  cardGap: { paddingVertical: 12 },
  form: { gap: space.md, paddingVertical: 8 },
  known: { paddingTop: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  optionText: { flex: 1, gap: 1 },
  extras: { marginTop: space.lg },
  small: { minHeight: 64 },
  summary: { marginTop: space.lg, paddingHorizontal: 4, gap: space.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  legal: { marginTop: space.md, textAlign: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, gap: 6, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cta: { flex: 1 },
}));

/** First slot of the day that starts at least an hour from now, or null. */
function firstSlot(day: number, now: number): number | null {
  return DELIVERY_SLOTS.find((h) => slotTime(day, h).getTime() > now + 3600_000) ?? null;
}

function dayLabel(offset: number) {
  if (offset === 0) return t('Сегодня');
  if (offset === 1) return t('Завтра');
  const { y, m, d } = bishkekDay(offset);
  return new Date(Date.UTC(y, m, d)).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
