import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CitySheet } from '@/components/city-sheet';
import { EmptyState } from '@/components/empty-state';
import { SwipeDeck, type SwipeDeckHandle } from '@/components/swipe-deck';
import { Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { fetchFeed, type ListingCard, recordSwipe, type SwipeDirection } from '@/lib/listings';
import { colors, space } from '@/theme/tokens';

export default function FeedScreen() {
  const { session } = useAuth();
  const [cards, setCards] = useState<ListingCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const seen = useRef<string[]>([]);
  const deck = useRef<SwipeDeckHandle>(null);

  const load = useCallback(async (reset = false) => {
    if (reset) seen.current = [];
    setError(false);
    try {
      const more = await fetchFeed(seen.current);
      more.forEach((c) => seen.current.push(c.id));
      setCards((prev) => (reset ? more : [...prev, ...more]));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load(true);
  }, [load, session?.user.id]);

  const onSwiped = useCallback(
    (card: ListingCard, dir: SwipeDirection) => {
      setCards((prev) => {
        const rest = prev.filter((c) => c.id !== card.id);
        if (rest.length < 4) load();
        return rest;
      });
      track('swipe', { direction: dir, listing_id: card.id });
      if (session) recordSwipe(card.id, dir).catch(() => undefined);
      if (dir === 'up') {
        if (!session) router.push('/auth');
        else track('favorite_added', { listing_id: card.id, source: 'swipe' });
      }
      if (dir === 'right') router.push({ pathname: '/listing/[id]', params: { id: card.id, buy: '1' } });
    },
    [load, session],
  );

  const onOpen = useCallback((card: ListingCard) => {
    track('listing_opened', { listing_id: card.id, source: 'feed' });
    router.push({ pathname: '/listing/[id]', params: { id: card.id } });
  }, []);

  return (
    <Screen>
      <View style={styles.header}>
        <Text variant="title">Reflora</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Город: Бишкек"
          onPress={() => setCityOpen(true)}
          style={({ pressed }) => [styles.city, pressed && { opacity: 0.8 }]}>
          <Ionicons name="location" size={14} color={colors.text} />
          <Text variant="label">Бишкек</Text>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.body}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : error ? (
          <EmptyState icon="cloud-offline" title="Не удалось загрузить" text="Проверьте интернет и попробуйте ещё раз." />
        ) : cards.length === 0 ? (
          <EmptyState
            icon="flower"
            title="Вы посмотрели все букеты"
            text="Загляните позже или откройте каталог."
            action={{ title: 'В каталог', href: '/catalog' }}
          />
        ) : (
          <SwipeDeck ref={deck} cards={cards} onSwiped={onSwiped} onOpen={onOpen} />
        )}
      </View>

      {cards.length > 0 && !loading ? (
        <View style={styles.actions}>
          <RoundButton icon="close" label="Пропустить" onPress={() => deck.current?.swipe('left')} />
          <RoundButton icon="heart" label="В избранное" onPress={() => deck.current?.swipe('up')} />
          <RoundButton icon="bag-handle" label="Купить" primary onPress={() => deck.current?.swipe('right')} />
        </View>
      ) : null}
      <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
    </Screen>
  );
}

function RoundButton({ icon, label, primary, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, primary && styles.roundPrimary, pressed && { transform: [{ scale: 0.94 }] }]}>
      <Ionicons name={icon} size={26} color={primary ? colors.accentText : colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: 999,
  },
  body: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: space.xl, paddingTop: space.lg },
  round: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
});
