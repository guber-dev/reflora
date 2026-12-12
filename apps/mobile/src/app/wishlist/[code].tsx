import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import type { ListingCard } from '@/lib/listings';
import { supabase } from '@/lib/supabase';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Public wishlist opened from a shared link: the owner's favourite bouquets. */
export default function WishlistScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [data, setData] = useState<{ name: string; cards: ListingCard[] } | null | undefined>(undefined);

  useEffect(() => {
    if (!code) return;
    supabase
      .rpc('shared_wishlist', { p_code: code })
      .then(({ data: rows, error }) => {
        const list = (rows ?? []) as { owner_name: string | null; card: ListingCard }[];
        if (error || !list.length) return setData(null);
        setData({ name: list[0].owner_name || 'Друг', cards: list.map((r) => r.card) });
      });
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
      <Text variant="title">Вишлист: {data.name}</Text>
      <Text tone="muted" style={styles.sub}>Букеты, которые нравятся. Выберите любой, чтобы подарить.</Text>
      {rows.map((r) => (
        <View key={r[0].id} style={styles.row}>
          {r.map((c) => (
            <ListingTile key={c.id} card={c} source="wishlist" />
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
