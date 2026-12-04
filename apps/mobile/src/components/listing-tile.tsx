import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { track } from '@/lib/analytics';
import { formatMoney } from '@/lib/format';
import type { ListingCard } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export function ListingTile({ card, source, onOpen }: { card: ListingCard; source: string; onOpen?: (card: ListingCard) => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.title}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
      onPress={() => {
        track('listing_opened', { listing_id: card.id, source });
        if (onOpen) return onOpen(card);
        router.push({ pathname: '/listing/[id]', params: { id: card.id } });
      }}>
      <View style={styles.photo}>
        <BouquetPhoto card={card} />
        {card.seller_is_demo ? (
          <View style={styles.demo}>
            <Text variant="caption" style={{ color: colors.accentText }}>ТЕСТ</Text>
          </View>
        ) : null}
      </View>
      <Text variant="label" style={styles.price}>{formatMoney(card.price_minor)}</Text>
      <View style={styles.titleRow}>
        <Text variant="caption" tone="muted" numberOfLines={1} style={styles.title}>{card.title}</Text>
        {card.seller_verified ? <VerifiedBadge size={13} /> : null}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  tile: { flex: 1, gap: 2 },
  photo: { aspectRatio: 0.8, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface, marginBottom: space.xs },
  price: { fontSize: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flexShrink: 1 },
  demo: { position: 'absolute', top: space.sm, left: space.sm, backgroundColor: colors.warning, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
}));
