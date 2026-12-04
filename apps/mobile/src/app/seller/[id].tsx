import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { ShopLocation } from '@/components/shop-location';
import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import { VerifiedBadge, verifiedColor } from '@/components/verified-badge';
import { useAuth } from '@/lib/auth';
import { fetchSellerPage, instagramHandle, instagramUrl, type SellerPage } from '@/lib/shop';
import { radius, space } from '@/theme/tokens';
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
  const pairs: (typeof page.listings)[] = [];
  for (let i = 0; i < page.listings.length; i += 2) pairs.push(page.listings.slice(i, i + 2));

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={back} style={backButtonStyle} />
      </View>

      <View style={styles.head}>
        <View style={styles.avatar}>
          <Ionicons name={page.type === 'shop' ? 'storefront' : 'person'} size={28} color={colors.accent} />
        </View>
        <View style={styles.headText}>
          <View style={styles.nameRow}>
            <Text variant="title" style={styles.name}>{page.name}</Text>
            {page.verified ? <VerifiedBadge size={22} /> : null}
          </View>
          <Text tone="muted">{page.type === 'shop' ? 'Цветочный магазин' : 'Частный продавец'}</Text>
        </View>
      </View>

      {page.verified ? (
        <View style={styles.verified}>
          <Ionicons name="shield-checkmark" size={18} color={verifiedColor} />
          <Text variant="caption" style={styles.verifiedText}>
            Проверенный магазин: мы убедились, что магазин настоящий и работает.
          </Text>
        </View>
      ) : null}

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
        <Fact icon="flower-outline" text={`Букетов в продаже: ${page.listings.length}`} />
      </View>

      {page.is_mine ? (
        <Button title="Редактировать профиль" variant="secondary" onPress={() => router.push('/shop/edit')} style={styles.edit} />
      ) : null}

      <View style={styles.grid}>
        {page.listings.length === 0 ? (
          <Text tone="muted">Сейчас букетов нет. Загляните позже.</Text>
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
  top: { flexDirection: 'row', marginBottom: space.md, marginLeft: -space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' },
  name: { flexShrink: 1 },
  verified: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(59,155,255,0.12)' },
  verifiedText: { flex: 1, color: colors.text },
  desc: { marginTop: space.lg },
  facts: { gap: space.sm, marginTop: space.lg },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  factText: { flex: 1 },
  edit: { marginTop: space.lg },
  grid: { marginTop: space.xl, gap: space.lg },
  row: { flexDirection: 'row', gap: space.md },
  spacer: { flex: 1 },
}));
