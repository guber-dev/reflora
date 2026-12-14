import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { gradient } from '@/components/bouquet-photo';
import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { ShopLocation } from '@/components/shop-location';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { photoUrl } from '@/lib/listings';
import { contactSupport } from '@/lib/support';
import { fetchSellerPage, instagramHandle, instagramUrl, type SellerPage } from '@/lib/shop';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Public page of a seller: shop profile, verified badge and its bouquets. */
export default function SellerScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [page, setPage] = useState<SellerPage | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    fetchSellerPage(id).then(setPage).catch(() => setPage(null));
  }, [id, session?.user.id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (page === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!page) {
    return (
      <Screen>
        <EmptyState icon="storefront" title="Продавец не найден" text="Возможно, он больше не продаёт." action={{ title: 'К букетам', href: '/' }} />
      </Screen>
    );
  }

  const ig = instagramUrl(page.instagram);
  const cover = page.listings.find((l) => l.photos[0])?.photos[0] ?? null;
  const pairs: (typeof page.listings)[] = [];
  for (let i = 0; i < page.listings.length; i += 2) pairs.push(page.listings.slice(i, i + 2));

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.topTitle}>Витрина магазина</Text>
        <View style={styles.round0} />
      </View>

      <View style={styles.hero}>
        {cover ? <Image source={{ uri: photoUrl(cover) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        <View style={[StyleSheet.absoluteFill, gradient('linear-gradient(0deg, rgba(33,19,20,0.89) 0%, rgba(39,19,19,0.47) 41%, rgba(0,0,0,0) 100%)', cover ? 'transparent' : colors.surfaceRaised)]} />
        {page.verified ? (
          <View style={styles.heroLine}>
            <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
            <Text variant="label" style={styles.heroText}>Проверенный магазин</Text>
          </View>
        ) : null}
        <Text variant="title" style={[styles.heroText, styles.heroName]} numberOfLines={2}>{page.name}</Text>
        <View style={styles.heroLine}>
          <Ionicons name="location-outline" size={16} color="#FFFFFF" />
          <Text variant="label" style={styles.heroText}>
            Бишкек · {page.listings.length} {plural(page.listings.length, 'товар', 'товара', 'товаров')}
          </Text>
        </View>
      </View>

      {page.description ? <Text style={styles.desc}>{page.description}</Text> : null}

      {page.type === 'shop' && (page.address || page.map_url) ? (
        <View style={styles.location}>
          <ShopLocation address={page.address} mapUrl={page.map_url} source="seller_page" />
        </View>
      ) : null}

      <View style={styles.facts}>
        {ig ? (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(ig)}>
            <Fact icon="logo-instagram" text={`@${instagramHandle(page.instagram)}`} accent />
          </Pressable>
        ) : null}
      </View>

      {!page.is_mine ? (
        // The shop's own number is shown in the order (owner's choice); before ordering questions go to Flava support.
        <Button
          title="Задать вопрос о букете"
          variant="secondary"
          icon={<Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.text} />}
          onPress={() => contactSupport(`Вопрос про магазин «${page.name}»`).catch(() => undefined)}
          style={styles.edit}
        />
      ) : null}

      {page.is_mine ? (
        <Button title="Редактировать профиль" variant="secondary" onPress={() => router.push('/shop/edit')} style={styles.edit} />
      ) : null}

      <View style={styles.grid}>
        {page.listings.length === 0 ? (
          <EmptyState icon="storefront" title="Приём заказов на паузе" text="Загляните позже." />
        ) : (
          pairs.map((p) => (
            <View key={p[0].id} style={styles.row}>
              {p.map((c) => (
                <ListingTile key={c.id} card={c} source="seller" />
              ))}
              {p.length === 1 ? <View style={styles.spacer} /> : null}
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

function plural(n: number, one: string, few: string, many: string) {
  const m = n % 100;
  if (m % 10 === 1 && m !== 11) return one;
  if ([2, 3, 4].includes(m % 10) && (m < 12 || m > 14)) return few;
  return many;
}

function Fact({ icon, text, accent }: { icon: keyof typeof Ionicons.glyphMap; text: string; accent?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={16} color={accent ? colors.accent : colors.textMuted} />
      <Text tone={accent ? 'accent' : 'muted'} style={styles.factText}>{text}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  location: { marginBottom: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  round0: { width: 42, height: 42 },
  hero: { height: 205, borderRadius: 25, overflow: 'hidden', justifyContent: 'flex-end', padding: 19, gap: 5 },
  heroLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroText: { color: '#FFFFFF' },
  heroName: { marginVertical: 2 },
  desc: { marginTop: space.lg },
  facts: { gap: space.sm, marginTop: space.lg },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  factText: { flex: 1 },
  edit: { marginTop: space.lg },
  grid: { marginTop: space.xl, gap: space.lg },
  row: { flexDirection: 'row', gap: space.md },
  spacer: { flex: 1 },
}));
