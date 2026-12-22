// Catalog tile (design kit «tile»): photo 0.89 with radius 19, price, title, shop; a heart in the corner adds to the wishlist.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { type ListingCard, toggleFavorite } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { useT } from '@/lib/i18n';

export function ListingTile({
  card,
  source,
  onOpen,
  heart = true,
  compact,
}: {
  card: ListingCard;
  source: string;
  onOpen?: (card: ListingCard) => void;
  /** Show the wishlist heart (off on someone else's wishlist). */
  heart?: boolean;
  /** Narrow tile for horizontal rows: no shop line. */
  compact?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  const t = useT();
  const { session } = useAuth();
  const soldOut = card.status !== 'active' || card.available_qty < 1;
  const [liked, setLiked] = useState(!!card.is_favorite || source === 'favorites');

  async function like() {
    if (!session) return router.push('/auth');
    setLiked((v) => !v);
    try {
      const fav = await toggleFavorite(card.id);
      setLiked(fav);
      if (fav) track('favorite_added', { listing_id: card.id, source });
    } catch {
      setLiked((v) => !v);
    }
  }

  return (
    <View style={styles.tile}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={card.title}
        style={({ pressed }) => [styles.open, pressed && { opacity: 0.85 }]}
        onPress={() => {
          track('listing_opened', { listing_id: card.id, source });
          if (onOpen) return onOpen(card);
          router.push({ pathname: '/listing/[id]', params: { id: card.id } });
        }}>
        <View style={styles.photo}>
          <BouquetPhoto card={card} />
          {soldOut ? (
            // Sold to someone else or taken off sale: still opens, the bouquet page shows similar ones.
            <>
              <View style={styles.soldVeil} />
              <View style={styles.soldPill}>
                <Text variant="caption" style={styles.soldText}>{t('Нет в наличии')}</Text>
              </View>
            </>
          ) : null}
          {card.seller_is_demo ? (
            <View style={styles.demo}>
              <Text variant="caption" style={{ color: colors.accentText }}>{t('ТЕСТ')}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.price}>{formatMoney(card.price_minor)}</Text>
        <Text numberOfLines={2} style={styles.title}>{card.title}</Text>
        {!compact ? (
          <View style={styles.shopRow}>
            <Text variant="caption" tone="muted" numberOfLines={1} style={styles.shop}>{card.seller_name}</Text>
            {card.seller_verified ? <VerifiedBadge size={12} /> : null}
          </View>
        ) : null}
      </Pressable>
      {heart ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${liked ? t('Убрать из вишлиста') : t('В вишлист')}: ${card.title}`}
          accessibilityState={{ selected: liked }}
          onPress={like}
          hitSlop={6}
          style={styles.heart}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? colors.brand : colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  soldVeil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, opacity: 0.45 },
  soldPill: { position: 'absolute', left: 9, bottom: 9, backgroundColor: colors.text, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 4 },
  soldText: { color: colors.bg, fontWeight: '700' },
  tile: { flex: 1, minWidth: 0 },
  open: { gap: 4, alignItems: 'flex-start' },
  photo: { width: '100%', aspectRatio: 0.89, borderRadius: 19, overflow: 'hidden', backgroundColor: colors.surface, marginBottom: 5 },
  price: { fontSize: 17, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: 14.5, lineHeight: 18, letterSpacing: -0.2 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shop: { flexShrink: 1 },
  heart: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    opacity: 0.94,
    boxShadow: '0 3px 9px rgba(83, 42, 58, 0.08)',
  },
  demo: { position: 'absolute', top: space.sm, left: space.sm, backgroundColor: colors.warning, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
}));
