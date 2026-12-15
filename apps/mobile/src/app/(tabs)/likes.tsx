// Вишлист (design kit 08 · likes): «Намекни о подарке», lists as chips, hidden delivery address, the wishes grid.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { gradient } from '@/components/bouquet-photo';
import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Chip, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { fetchCardsByIds, myWishlists, type Wishlist, wishlistListingIds, wishlistUrl } from '@/lib/gifts';
import { fetchFavorites, type ListingCard } from '@/lib/listings';
import { mySavedAddresses, type SavedAddress } from '@/lib/onboarding';
import { shareLink, shareUrl } from '@/lib/share';
import { showToast } from '@/lib/toast';
import { useTabBarSpace } from '@/lib/tab-bar';
import { makeStyles, useColors } from '@/theme/theme';

const HEART = require('@/assets/images/onboarding/heart.webp');

export default function LikesScreen() {
  const styles = useStyles();
  const barSpace = useTabBarSpace();
  const colors = useColors();
  const { session } = useAuth();
  const [lists, setLists] = useState<Wishlist[] | null>(null);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [items, setItems] = useState<ListingCard[]>([]);

  const load = useCallback(async () => {
    if (!session) return;
    const [l, f, a] = await Promise.all([myWishlists(), fetchFavorites().catch(() => []), mySavedAddresses()]);
    setLists(l);
    setFavorites(f);
    setAddresses(a);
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
        .then((c) => alive && setItems(c))
        .catch(() => alive && setItems([]));
      return () => {
        alive = false;
      };
    }, [list, favorites]),
  );

  async function share() {
    const w = current;
    const text = `Мой вишлист${w && !w.is_default ? ` «${w.name}»` : ''} во Flava`;
    const r =
      !w || w.is_default || !w.share_code
        ? await shareLink('favorites', null, text).catch(() => null)
        : await shareUrl(wishlistUrl(config.appUrl, w.share_code), text).catch(() => null);
    if (r === 'copied') showToast('Ссылка скопирована');
  }

  const addr = addresses.find((a) => a.id === current?.address_id);
  const edit = (id?: string) => router.push(id ? { pathname: '/wishlist-edit', params: { id } } : '/wishlist-edit');

  return (
    <Screen padded={false}>
      <View style={styles.top}>
        <Text variant="title" style={styles.topTitle}>Вишлист</Text>
        {session ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Поделиться вишлистом" onPress={share} disabled={!items.length} style={[styles.round, !items.length && { opacity: 0.4 }]}>
            <Ionicons name="share-outline" size={21} color={colors.text} />
          </Pressable>
        ) : null}
      </View>

      {!session ? (
        <EmptyState icon="heart" title="Чего тебе хочется?" text="Войди, чтобы собирать вишлист и делиться им с близкими" action={{ title: 'Войти', href: '/auth' }} />
      ) : lists === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : !favorites.length && lists.length < 2 ? (
        <EmptyState icon="heart" title="Чего тебе хочется?" text="Свайпай вправо, чтобы добавить подарок в свой вишлист" action={{ title: 'Выбрать подарок', href: '/' }} />
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, styles.grow, { paddingBottom: barSpace + 16 }]}>
          {items.length > 0 ? (
            <Pressable accessibilityRole="button" onPress={share} style={[styles.banner, gradient('linear-gradient(120deg, #fff1ee, #ffd0dc)', '#FFE3E6')]}>
              <View style={styles.bannerText}>
                <Text style={styles.bannerTitle}>Намекни о подарке</Text>
                <View style={styles.bannerLink}>
                  <Text style={styles.bannerSmall}>Поделись вишлистом</Text>
                  <Ionicons name="arrow-forward" size={15} color="#DC223A" />
                </View>
              </View>
              <Image source={HEART} style={styles.bannerHeart} contentFit="contain" />
            </Pressable>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noGrow} contentContainerStyle={styles.chips}>
            <Chip label="Все" selected={!list} onPress={() => setSelected(null)} />
            {lists
              .filter((w) => !w.is_default)
              .map((w) => (
                <Chip key={w.id} label={w.name} selected={list?.id === w.id} onPress={() => setSelected(w.id)} />
              ))}
            <Pressable accessibilityRole="button" onPress={() => edit()} style={styles.addList} hitSlop={6}>
              <Ionicons name="add" size={16} color={colors.accent} />
              <Text variant="label" tone="accent">Новый список</Text>
            </Pressable>
          </ScrollView>

          <View style={styles.subtitle}>
            <Text variant="heading">{list ? list.name : 'Мои желания'} · {items.length}</Text>
            {current ? (
              <Pressable accessibilityRole="button" onPress={() => edit(current.id)} hitSlop={8} style={styles.linkRow}>
                {list ? null : <Ionicons name="lock-closed-outline" size={15} color={colors.text} />}
                <Text variant="label">{list ? 'Изменить' : 'Адрес'}</Text>
              </Pressable>
            ) : null}
          </View>

          {current ? (
            <Pressable accessibilityRole="button" onPress={() => edit(current.id)} style={styles.addressBadge}>
              <Ionicons name="lock-closed" size={16} color={colors.brand} />
              <Text variant="label" style={styles.addressText} numberOfLines={1}>
                {addr ? `${addr.label} · адрес скрыт` : 'Куда доставить подарок?'}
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
              title="Нет доступных подарков"
              text="Добавь сюда букеты из вишлиста"
              action={list ? { title: 'Добавить желания', onPress: () => edit(list.id) } : { title: 'В каталог', href: '/catalog' }}
            />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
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
