// Вишлист (design kit 08 · likes): «Мои» / «Близких» like «Заказы». Мои: «Намекни о подарке», lists as chips, hidden
// delivery address, the wishes grid. Близких: people whose wishlist links I opened, nearest birthday first.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { gradient } from '@/components/bouquet-photo';
import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Chip, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import {
  fetchCardsByIds,
  forgetReceivedWishlists,
  myReceivedWishlists,
  myWishlists,
  type ReceivedPerson,
  saveReceivedWishlist,
  type Wishlist,
  wishlistListingIds,
  wishlistUrl,
} from '@/lib/gifts';
import { fetchFavorites, type ListingCard, photoUrl } from '@/lib/listings';
import { mySavedAddresses, type SavedAddress } from '@/lib/onboarding';
import { shareLink, shareUrl } from '@/lib/share';
import { showToast } from '@/lib/toast';
import { useTabBarSpace } from '@/lib/tab-bar';
import { makeStyles, useColors } from '@/theme/theme';
import { t, tn, useT } from '@/lib/i18n';

const HEART = require('@/assets/images/onboarding/heart.webp');

export default function LikesScreen() {
  const t = useT();
  const styles = useStyles();
  const barSpace = useTabBarSpace();
  const colors = useColors();
  const { session } = useAuth();
  const [lists, setLists] = useState<Wishlist[] | null>(null);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [items, setItems] = useState<ListingCard[]>([]);
  const [people, setPeople] = useState<ReceivedPerson[]>([]);
  const [theirs, setTheirs] = useState(false);
  // the catalog tile «Вишлисты близких» opens this tab on «Близких»
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (tab === 'theirs') {
      setTheirs(true);
      router.setParams({ tab: undefined });
    }
  }, [tab]);

  const load = useCallback(async () => {
    if (!session) return;
    const [l, f, a, p] = await Promise.all([
      myWishlists(),
      fetchFavorites().catch(() => []),
      mySavedAddresses(),
      myReceivedWishlists().catch(() => [] as ReceivedPerson[]),
    ]);
    setLists(l);
    setFavorites(sortAvailable(f));
    setAddresses(a);
    setPeople(p);
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => setLists([]));
    }, [load]),
  );

  const defaultList = lists?.find((w) => w.is_default) ?? null;
  const list = lists?.find((w) => w.id === selected && !w.is_default) ?? null;
  const current = list ?? defaultList;

  useFocusEffect(
    useCallback(() => {
      if (!list) return setItems(favorites);
      let alive = true;
      wishlistListingIds(list, [])
        .then(fetchCardsByIds)
        .then((c) => alive && setItems(sortAvailable(c)))
        .catch(() => alive && setItems([]));
      return () => {
        alive = false;
      };
    }, [list, favorites]),
  );

  async function share() {
    const w = current;
    const text = w && !w.is_default ? t('Мой вишлист «{name}» во Flava', { name: w.name }) : t('Мой вишлист во Flava');
    const r =
      !w || w.is_default || !w.share_code
        ? await shareLink('favorites', null, text).catch(() => null)
        : await shareUrl(wishlistUrl(config.appUrl, w.share_code), text).catch(() => null);
    if (r === 'copied') showToast('Ссылка скопирована');
  }

  function remove(p: ReceivedPerson) {
    setPeople((list) => list.filter((x) => x.contact_id !== p.contact_id));
    forgetReceivedWishlists(p.contact_id)
      .then(() =>
        showToast(t('{name}: убрали из «Близких»', { name: p.name }), {
          label: t('Отменить'),
          onPress: () => {
            Promise.all([...p.lists].reverse().map((l) => saveReceivedWishlist(l.code)))
              .then(() => load())
              .catch(() => undefined);
          },
        }),
      )
      .catch(() => {
        showToast('Не получилось убрать');
        load().catch(() => undefined);
      });
  }

  const addr = addresses.find((a) => a.id === current?.address_id);
  const edit = (id?: string) => router.push(id ? { pathname: '/wishlist-edit', params: { id } } : '/wishlist-edit');

  return (
    <Screen padded={false}>
      <View style={styles.top}>
        <Text variant="title" style={styles.topTitle}>{t('Вишлист')}</Text>
        {session ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Поделиться вишлистом')} onPress={share} disabled={!items.length} style={[styles.round, !items.length && { opacity: 0.4 }]}>
            <Ionicons name="share-outline" size={21} color={colors.text} />
          </Pressable>
        ) : null}
      </View>

      {session ? (
        <View style={styles.tabs}>
          <Chip label={t('Мои')} selected={!theirs} onPress={() => setTheirs(false)} />
          <Chip label={`${t('Близких')}${people.length ? ` · ${people.length}` : ''}`} selected={theirs} onPress={() => setTheirs(true)} />
        </View>
      ) : null}
      {!session ? (
        <EmptyState icon="heart" title={t('Чего тебе хочется?')} text={t('Войди, чтобы собирать вишлист и делиться им с близкими')} action={{ title: t('Войти'), href: '/auth' }} />
      ) : theirs ? (
        <ScrollView contentContainerStyle={[styles.scroll, styles.grow, { paddingBottom: barSpace + 16 }]}>
          {people.length ? (
            <>
              {people.map((p) => (
                <PersonRow key={p.contact_id} person={p} onRemove={() => remove(p)} />
              ))}
              <Text variant="caption" tone="muted" style={styles.hint}>{t('Удерживай карточку, чтобы убрать человека из этого списка')}</Text>
            </>
          ) : (
            <EmptyState
              icon="people-outline"
              title={t('Здесь будут вишлисты близких')}
              text={t('Открой ссылку на вишлист, которую тебе прислали, и он сохранится здесь')}
            />
          )}
        </ScrollView>
      ) : lists === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : !favorites.length && lists.length < 2 ? (
        <EmptyState icon="heart" title={t('Чего тебе хочется?')} text={t('Свайпай вправо, чтобы добавить подарок в свой вишлист')} action={{ title: t('Выбрать подарок'), href: '/' }} />
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, styles.grow, { paddingBottom: barSpace + 16 }]}>
          {items.length > 0 ? (
            <Pressable accessibilityRole="button" onPress={share} style={[styles.banner, gradient('linear-gradient(120deg, #fff1ee, #ffd0dc)', '#FFE3E6')]}>
              <View style={styles.bannerText}>
                <Text style={styles.bannerTitle}>{t('Намекни о подарке')}</Text>
                <View style={styles.bannerLink}>
                  <Text style={styles.bannerSmall}>{t('Поделись вишлистом')}</Text>
                  <Ionicons name="arrow-forward" size={15} color="#DC223A" />
                </View>
              </View>
              <Image source={HEART} style={styles.bannerHeart} contentFit="contain" />
            </Pressable>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noGrow} contentContainerStyle={styles.chips}>
            <Chip label={t('Все')} selected={!list} onPress={() => setSelected(null)} />
            {lists
              .filter((w) => !w.is_default)
              .map((w) => (
                <Chip key={w.id} label={w.name} selected={list?.id === w.id} onPress={() => setSelected(w.id)} />
              ))}
            <Pressable accessibilityRole="button" onPress={() => edit()} style={styles.addList} hitSlop={6}>
              <Ionicons name="add" size={16} color={colors.accent} />
              <Text variant="label" tone="accent">{t('Новый список')}</Text>
            </Pressable>
          </ScrollView>

          <View style={styles.subtitle}>
            <Text variant="heading">{list ? list.name : t('Мои желания')} · {items.length}</Text>
            {current ? (
              <Pressable accessibilityRole="button" onPress={() => edit(current.id)} hitSlop={8} style={styles.linkRow}>
                {list ? null : <Ionicons name="lock-closed-outline" size={15} color={colors.text} />}
                <Text variant="label">{list ? t('Изменить') : t('Адрес')}</Text>
              </Pressable>
            ) : null}
          </View>

          {current ? (
            <Pressable accessibilityRole="button" onPress={() => edit(current.id)} style={styles.addressBadge}>
              <Ionicons name="lock-closed" size={16} color={colors.brand} />
              <Text variant="label" style={styles.addressText} numberOfLines={1}>
                {addr ? `${addr.label} · ${t('адрес скрыт')}` : t('Куда доставить подарок?')}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}

          {items.length ? (
            <View style={styles.grid}>
              {items.map((c) => (
                <View key={c.id} style={styles.cell}>
                  <ListingTile card={c} source="favorites" heart={!list} />
                </View>
              ))}
            </View>
          ) : (
            // The empty state fills what is left under the address row, so it sits mid-screen, not under the header.
            <EmptyState
              icon="gift-outline"
              title={t('Нет доступных подарков')}
              text={t('Добавь сюда букеты из вишлиста')}
              action={list ? { title: t('Добавить желания'), onPress: () => edit(list.id) } : { title: t('В каталог'), href: '/catalog' }}
            />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const sortAvailable = (cards: ListingCard[]) =>
  [...cards].sort((a, b) => Number(a.status !== 'active' || a.available_qty < 1) - Number(b.status !== 'active' || b.available_qty < 1));


function birthdayText(days: number | null) {
  if (days === null || days > 30) return null;
  if (days === 0) return t('ДР сегодня');
  if (days === 1) return t('ДР завтра');
  return t('ДР через {n} {days}', { n: days, days: tn(days, 'день', 'дня', 'дней') });
}

/** One person in «Близких»: my name for them, their lists, the nearest birthday, three bouquets. Opens their newest list. */
function PersonRow({ person, onRemove }: { person: ReceivedPerson; onRemove: () => void }) {
  const styles = useStyles();
  const latest = person.lists[0];
  const what =
    person.lists.length > 1
      ? `${person.lists.length} ${tn(person.lists.length, 'список', 'списка', 'списков')} · ${person.items} ${tn(person.items, 'желание', 'желания', 'желаний')}`
      : `${latest.list_name} · ${person.items} ${tn(person.items, 'желание', 'желания', 'желаний')}`;
  const bday = birthdayText(person.days_to_birthday);
  const photos = person.lists.flatMap((l) => l.photos).slice(0, 3);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('Вишлист')}: ${person.name}`}
      onPress={() => router.push({ pathname: '/wishlist/[code]', params: { code: latest.code } })}
      onLongPress={onRemove}
      style={({ pressed }) => [styles.person, pressed && { opacity: 0.8 }]}>
      <Avatar path={person.avatar_path} name={person.name} size={46} />
      <View style={styles.personText}>
        <Text variant="label" numberOfLines={1}>{person.name}</Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>{what}</Text>
        {bday ? (
          <View style={styles.bday}>
            <Text variant="caption" tone="accent" style={styles.bdayText}>{bday}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.thumbs}>
        {photos.map((p, i) => (
          <Image key={`${p}-${i}`} source={{ uri: photoUrl(p) }} style={styles.thumb} contentFit="cover" />
        ))}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  tabs: { flexDirection: 'row', gap: 7, paddingHorizontal: 18, paddingTop: 2, paddingBottom: 12 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 18, padding: 12, marginBottom: 10 },
  personText: { flex: 1, gap: 2 },
  bday: { alignSelf: 'flex-start', backgroundColor: colors.accentSoft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, marginTop: 4 },
  bdayText: { fontWeight: '700' },
  thumbs: { flexDirection: 'row', gap: 4 },
  thumb: { width: 34, height: 42, borderRadius: 8, backgroundColor: colors.surfaceRaised },
  hint: { textAlign: 'center', marginTop: 6 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, minHeight: 65 },
  topTitle: { fontSize: 30, lineHeight: 36 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18 },
  grow: { flexGrow: 1 },
  noGrow: { flexGrow: 0 },
  banner: { flexDirection: 'row', alignItems: 'center', borderRadius: 22, minHeight: 105, padding: 19, marginTop: 3, marginBottom: 21, overflow: 'hidden' },
  bannerText: { flex: 1 },
  bannerTitle: { color: '#191719', fontSize: 19, fontWeight: '700', letterSpacing: -0.8 },
  bannerLink: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  bannerSmall: { color: '#DC223A', fontSize: 14 },
  bannerHeart: { width: 92, height: 92, marginRight: -6, transform: [{ rotate: '-9deg' }] },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 3 },
  addList: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10 },
  subtitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 10 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addressBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accentSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 16 },
  addressText: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 21 },
  cell: { width: '47.8%' },
}));
