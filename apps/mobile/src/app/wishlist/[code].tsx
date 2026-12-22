import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Avatar } from '@/components/avatar';
import { ListingTile } from '@/components/listing-tile';
import { Chip, Screen, Text } from '@/components/ui';
import type { ListingCard } from '@/lib/listings';
import { MONTHS, saveSpecialDate } from '@/lib/dates';
import {
  myGiftContacts,
  myReceivedWishlists,
  type ReceivedList,
  rememberPendingWishlist,
  saveReceivedWishlist,
  setGiftContext,
  sharedWishlist,
  undoReceivedWishlist,
  type WishlistOwnerContact,
  wishlistOwnerContact,
} from '@/lib/gifts';
import { useAuth } from '@/lib/auth';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

const soldOut = (c: ListingCard) => c.status !== 'active' || c.available_qty < 1;

/** Public wishlist opened from a shared link: the owner's favourite bouquets. */
export default function WishlistScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [data, setData] = useState<{ name: string; list: string; canDeliver: boolean; address: string | null; cards: ListingCard[] } | null | undefined>(undefined);

  const [contact, setContact] = useState<WishlistOwnerContact | null>(null);
  const [dateAdded, setDateAdded] = useState(false);
  const { session } = useAuth();
  /** This person in my «Близкие»: the contact, my name for them, their photo, all their lists I keep. */
  const [mine, setMine] = useState<{ id: string; name: string; avatar: string | null; lists: ReceivedList[] } | null>(null);
  const autoSaved = useRef<string | null>(null);

  async function loadMine(contactId: string) {
    const [contacts, people] = await Promise.all([myGiftContacts(), myReceivedWishlists().catch(() => [])]);
    const c = contacts.find((x) => x.id === contactId);
    const p = people.find((x) => x.contact_id === contactId);
    if (c) setMine({ id: c.id, name: c.name, avatar: p?.avatar_path ?? null, lists: p?.lists ?? [] });
  }

  // Opening the link keeps it: «Вишлист → Близких», the contact and the shared birthday. «Отменить» takes it back.
  async function save(auto: boolean) {
    if (!code) return;
    if (!session) {
      if (auto) return rememberPendingWishlist(code);
      return router.push('/auth');
    }
    try {
      const r = await saveReceivedWishlist(code);
      if (!r) return; // my own wishlist
      if (r.date_added) setDateAdded(true);
      await loadMine(r.contact_id).catch(() => undefined);
      if (r.created || r.new_list || !auto) {
        showToast('Сохранили во «Вишлист → Близких»', {
          label: t('Отменить'),
          onPress: () => {
            undoReceivedWishlist(r, code)
              .then(() => {
                setMine(null);
                if (r.date_added) setDateAdded(false);
              })
              .catch(() => showToast('Не получилось отменить'));
          },
        });
      }
    } catch {
      if (!auto) showToast('Не получилось сохранить');
    }
  }

  useEffect(() => {
    if (!code || autoSaved.current === code + !!session) return;
    autoSaved.current = code + !!session;
    void save(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, session]);

  // back from «Переименовать»: show the new name
  const mineId = mine?.id;
  useFocusEffect(
    useCallback(() => {
      if (mineId) loadMine(mineId).catch(() => undefined);
    }, [mineId]),
  );

  useEffect(() => {
    if (!code) return;
    wishlistOwnerContact(code).then(setContact).catch(() => undefined);
    sharedWishlist(code)
      .then((rows) => {
        let list = rows;
        if (!list.length) return setData(null);
        // bouquets that are no longer available go to the end
        list = [...list].sort((a, b) => Number(soldOut(a.card)) - Number(soldOut(b.card)));
        const name = list[0].owner_name || t('Друг');
        setData({ name, list: list[0].list_name, canDeliver: list[0].can_deliver, address: list[0].address_text, cards: list.map((r) => r.card) });
        // checkout offers "gift to this person"; their address is copied on the server and never shown
        setGiftContext(list[0].can_deliver ? { code, ownerName: name } : null);
      })
      .catch(() => setData(null));
  }, [code]);

  async function addBirthday() {
    if (!contact?.birth_month || !contact.birth_day || !data) return;
    try {
      const mm = String(contact.birth_month).padStart(2, '0');
      const dd = String(contact.birth_day).padStart(2, '0');
      await saveSpecialDate({ name: t('День рождения: {name}', { name: data.name }), on_date: `2000-${mm}-${dd}`, yearly: true, remind: true, lead_days: 3, contact_id: null });
      setDateAdded(true);
      showToast('Добавили в «Даты и напоминания»');
    } catch {
      showToast('Не получилось добавить дату');
    }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (data === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen>
        <EmptyState icon="heart" title={t('Вишлист пока пуст')} text={t('Здесь появятся букеты, которые понравились владельцу. Загляни позже')} action={{ title: t('К букетам'), href: '/' }} />
      </Screen>
    );
  }
  const rows: ListingCard[][] = [];
  for (let i = 0; i < data.cards.length; i += 2) rows.push(data.cards.slice(i, i + 2));
  // Design kit 12 · partner: whose wishes, the city only, then the wishes. The street is never shown.
  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle} numberOfLines={1}>{data.list}</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.profile}>
          {mine?.avatar ? (
            <View style={styles.avatarGap}>
              <Avatar path={mine.avatar} name={mine.name} size={79} />
            </View>
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.initial}>{(mine?.name ?? data.name).slice(0, 1).toUpperCase()}</Text>
            </View>
          )}
          <Text variant="title">{mine?.name ?? data.name}</Text>
          <View style={styles.city}>
            <Ionicons name="location-outline" size={15} color={colors.textMuted} />
            <Text tone="muted">{mine && mine.name !== data.name ? t('Бишкек · во Flava {name}', { name: data.name }) : t('Бишкек')}</Text>
          </View>
          {mine ? (
            <View style={styles.city}>
              <Ionicons name="checkmark-circle" size={17} color={colors.brand} />
              <Text variant="label">{t('В твоих близких')}</Text>
              <Text tone="muted"> · </Text>
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/recipient-edit', params: { id: mine.id } })} hitSlop={8}>
                <Text variant="label" tone="accent">{t('Переименовать')}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => save(false)} hitSlop={8} style={styles.city}>
              <Ionicons name="person-add-outline" size={17} color={colors.accent} />
              <Text variant="label" tone="accent">{t('Сохранить в близкие')}</Text>
            </Pressable>
          )}
        </View>
        {mine && mine.lists.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noGrow} contentContainerStyle={styles.chips}>
            {mine.lists.map((l) => (
              <Chip
                key={l.code}
                label={`${l.list_name} · ${l.items}`}
                selected={l.code === code?.toLowerCase()}
                onPress={() => l.code !== code?.toLowerCase() && router.setParams({ code: l.code })}
              />
            ))}
          </ScrollView>
        ) : null}
        {contact && (contact.phone || contact.birth_month) ? (
          <View style={styles.contact}>
            {contact.birth_month && contact.birth_day ? (
              <View style={styles.contactRow}>
                <Ionicons name="gift-outline" size={18} color={colors.brand} />
                <Text style={styles.infoText}>{t('День рождения')} {contact.birth_day} {MONTHS[contact.birth_month - 1]}</Text>
                {dateAdded ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.brand} />
                ) : (
                  <Pressable accessibilityRole="button" onPress={addBirthday} hitSlop={8}>
                    <Text variant="label" tone="accent">{t('Напомнить')}</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
            {contact.phone ? (
              <Pressable accessibilityRole="button" style={styles.contactRow} onPress={() => Linking.openURL(`tel:${contact.phone!.replace(/[^\d+]/g, '')}`).catch(() => undefined)}>
                <Ionicons name="call-outline" size={18} color={colors.brand} />
                <Text style={styles.infoText}>{contact.phone}</Text>
                <Text variant="label" tone="accent">{t('Позвонить')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.info}>
          <Ionicons name={data.canDeliver ? 'lock-closed' : 'gift-outline'} size={17} color={colors.brand} />
          <Text style={styles.infoText}>
            {data.canDeliver
              ? data.address
                ? t('Адрес доставки: {address}. При оформлении выбери этого человека в «Кому доставить?»', { address: data.address })
                : t('Адрес скрыт. Выбери подарок, и магазин доставит его по сохранённому адресу')
              : t('Выбери подарок для близкого человека. Адрес можно указать при оформлении')}
          </Text>
        </View>
        <Text variant="heading" style={styles.subtitle}>{t('Желания')} · {data.cards.length}</Text>
        {rows.map((r) => (
          <View key={r[0].id} style={styles.row}>
            {r.map((c) => (
              <ListingTile key={c.id} card={c} source="wishlist" heart={false} />
            ))}
            {r.length === 1 ? <View style={styles.spacer} /> : null}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 32 },
  profile: { alignItems: 'center', gap: 6, marginTop: 6, marginBottom: 18 },
  avatarGap: { marginBottom: 6 },
  noGrow: { flexGrow: 0, marginBottom: 14 },
  chips: { flexDirection: 'row', gap: 7, paddingVertical: 3 },
  avatar: { width: 79, height: 79, borderRadius: 40, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  initial: { fontSize: 32, fontWeight: '700', color: colors.brand },
  city: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.accentSoft, borderRadius: 16, padding: 14 },
  infoText: { flex: 1, fontSize: 14, lineHeight: 19 },
  contact: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 14, marginBottom: 10 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  subtitle: { marginTop: 20, marginBottom: 13 },
  row: { flexDirection: 'row', gap: 12, marginBottom: 21 },
  spacer: { flex: 1 },
}));
