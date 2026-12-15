import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Screen, Text } from '@/components/ui';
import type { ListingCard } from '@/lib/listings';
import { MONTHS, saveSpecialDate } from '@/lib/dates';
import { myGiftContacts, saveGiftContact, setGiftContext, sharedWishlist, type WishlistOwnerContact, wishlistOwnerContact } from '@/lib/gifts';
import { useAuth } from '@/lib/auth';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';

/** Public wishlist opened from a shared link: the owner's favourite bouquets. */
export default function WishlistScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [data, setData] = useState<{ name: string; list: string; canDeliver: boolean; address: string | null; cards: ListingCard[] } | null | undefined>(undefined);

  const [contact, setContact] = useState<WishlistOwnerContact | null>(null);
  const [dateAdded, setDateAdded] = useState(false);
  const { session } = useAuth();
  /** Already in «Близкие» (saved from this link), so checkout shows this person with their photo. */
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!code || !session) return;
    myGiftContacts()
      .then((list) => setSaved(list.some((c) => c.wishlist_code === code)))
      .catch(() => undefined);
  }, [code, session]);

  async function saveToContacts() {
    if (!data || !code) return;
    if (!session) return router.push('/auth');
    try {
      await saveGiftContact({ name: data.name, phone: contact?.phone ?? null, wishlist_code: code });
      setSaved(true);
      showToast('Добавили в «Близкие»');
    } catch {
      showToast('Не получилось сохранить');
    }
  }

  useEffect(() => {
    if (!code) return;
    wishlistOwnerContact(code).then(setContact).catch(() => undefined);
    sharedWishlist(code)
      .then((list) => {
        if (!list.length) return setData(null);
        const name = list[0].owner_name || 'Друг';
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
      await saveSpecialDate({ name: `День рождения: ${data.name}`, on_date: `2000-${mm}-${dd}`, yearly: true, remind: true, lead_days: 3, contact_id: null });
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
        <EmptyState icon="heart" title="Вишлист пока пуст" text="Здесь появятся букеты, которые понравились владельцу. Загляни позже" action={{ title: 'К букетам', href: '/' }} />
      </Screen>
    );
  }
  const rows: ListingCard[][] = [];
  for (let i = 0; i < data.cards.length; i += 2) rows.push(data.cards.slice(i, i + 2));
  // Design kit 12 · partner: whose wishes, the city only, then the wishes. The street is never shown.
  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle} numberOfLines={1}>{data.list}</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            <Text style={styles.initial}>{data.name.slice(0, 1).toUpperCase()}</Text>
          </View>
          <Text variant="title">{data.name}</Text>
          <View style={styles.city}>
            <Ionicons name="location-outline" size={15} color={colors.textMuted} />
            <Text tone="muted">Бишкек</Text>
          </View>
          {data.canDeliver ? (
            saved ? (
              <View style={styles.city}>
                <Ionicons name="checkmark-circle" size={17} color={colors.brand} />
                <Text variant="label">В ваших близких</Text>
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={saveToContacts} hitSlop={8} style={styles.city}>
                <Ionicons name="person-add-outline" size={17} color={colors.accent} />
                <Text variant="label" tone="accent">Сохранить в близкие</Text>
              </Pressable>
            )
          ) : null}
        </View>
        {contact && (contact.phone || contact.birth_month) ? (
          <View style={styles.contact}>
            {contact.birth_month && contact.birth_day ? (
              <View style={styles.contactRow}>
                <Ionicons name="gift-outline" size={18} color={colors.brand} />
                <Text style={styles.infoText}>День рождения {contact.birth_day} {MONTHS[contact.birth_month - 1]}</Text>
                {dateAdded ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.brand} />
                ) : (
                  <Pressable accessibilityRole="button" onPress={addBirthday} hitSlop={8}>
                    <Text variant="label" tone="accent">Напомнить</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
            {contact.phone ? (
              <Pressable accessibilityRole="button" style={styles.contactRow} onPress={() => Linking.openURL(`tel:${contact.phone!.replace(/[^\d+]/g, '')}`).catch(() => undefined)}>
                <Ionicons name="call-outline" size={18} color={colors.brand} />
                <Text style={styles.infoText}>{contact.phone}</Text>
                <Text variant="label" tone="accent">Позвонить</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.info}>
          <Ionicons name={data.canDeliver ? 'lock-closed' : 'gift-outline'} size={17} color={colors.brand} />
          <Text style={styles.infoText}>
            {data.canDeliver
              ? data.address
                ? `Адрес доставки: ${data.address}. При оформлении выбери этого человека в «Кому доставить?»`
                : 'Адрес скрыт. Выбери подарок, и магазин доставит его по сохранённому адресу'
              : 'Выбери подарок для близкого человека. Адрес можно указать при оформлении'}
          </Text>
        </View>
        <Text variant="heading" style={styles.subtitle}>Желания · {data.cards.length}</Text>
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
