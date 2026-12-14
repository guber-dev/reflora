import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import type { ListingCard } from '@/lib/listings';
import { setGiftContext, sharedWishlist } from '@/lib/gifts';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Public wishlist opened from a shared link: the owner's favourite bouquets. */
export default function WishlistScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [data, setData] = useState<{ name: string; list: string; canDeliver: boolean; address: string | null; cards: ListingCard[] } | null | undefined>(undefined);

  useEffect(() => {
    if (!code) return;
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
        <EmptyState icon="heart" title="Вишлист пока пуст" text="Здесь появятся букеты, которые понравились владельцу. Загляните позже." action={{ title: 'К букетам', href: '/' }} />
      </Screen>
    );
  }
  const rows: ListingCard[][] = [];
  for (let i = 0; i < data.cards.length; i += 2) rows.push(data.cards.slice(i, i + 2));
  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Button title="Назад" variant="ghost" onPress={back} style={backButtonStyle} />
      <Text variant="title">{data.list}: {data.name}</Text>
      <Text tone="muted" style={styles.sub}>Букеты, которые нравятся. Выберите любой, чтобы подарить.</Text>
      {data.canDeliver ? (
        <Text tone="muted" style={styles.sub}>
          {data.address ? `Адрес доставки: ${data.address}. ` : 'Адрес скрыт, его знает только магазин. '}При оформлении выберите «В подарок», и букет приедет получателю.
        </Text>
      ) : (
        <Text tone="muted" style={styles.sub}>Владелец ещё не указал адрес доставки, но вы можете ввести адрес сами при оформлении.</Text>
      )}
      {rows.map((r) => (
        <View key={r[0].id} style={styles.row}>
          {r.map((c) => (
            <ListingTile key={c.id} card={c} source="wishlist" heart={false} />
          ))}
          {r.length === 1 ? <View style={styles.spacer} /> : null}
        </View>
      ))}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sub: { marginTop: space.xs, marginBottom: space.lg },
  row: { flexDirection: 'row', gap: space.md, marginBottom: space.md },
  spacer: { flex: 1 },
}));
