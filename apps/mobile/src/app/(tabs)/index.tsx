import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { BrandLogo } from '@/components/brand-logo';
import { CitySheet } from '@/components/city-sheet';
import { EmptyState } from '@/components/empty-state';
import { HeartBanner } from '@/components/heart-banner';
import { ListingDetail } from '@/components/listing-detail';
import { type DeckAction, SwipeDeck, type SwipeDeckHandle } from '@/components/swipe-deck';
import { Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { fetchFeed, type ListingCard, recordSwipe, searchListings, toggleFavorite } from '@/lib/listings';
import { shareLink } from '@/lib/share';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function FeedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile } = useAuth();
  const [cards, setCards] = useState<ListingCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [cityOpen, setCityOpen] = useState(false);
  /** Bouquet opened in place over the feed (no page change). */
  const [opened, setOpened] = useState<ListingCard | null>(null);
  /** 0 = card in the feed, 1 = details open; drives the in-place opening and fades the buttons. */
  const openProgress = useSharedValue(0);
  /** Photo the opened bouquet is on, so the feed card shows the same one after closing. */
  const [shown, setShown] = useState<{ id: string; index: number } | null>(null);
  const [bodySize, setBodySize] = useState({ w: 0, h: 0 });
  const actionsStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - openProgress.value * 3) }));
  const seen = useRef<string[]>([]);
  const deck = useRef<SwipeDeckHandle>(null);
  /** Last swipes of this session, newest last, so a mistaken swipe can be undone. */
  const [history, setHistory] = useState<{ card: ListingCard; action: DeckAction }[]>([]);
  /**
   * Replay mode: after the personal feed runs out the user can watch all bouquets again.
   * The feed hides bouquets swiped in the last days, so replay pages through the catalog instead.
   */
  const replay = useRef<{ offset: number; done: boolean } | null>(null);
  const loadingMore = useRef(false);

  const load = useCallback(async (reset = false) => {
    if (reset) {
      seen.current = [];
      replay.current = null;
    }
    if (loadingMore.current && !reset) return;
    loadingMore.current = true;
    setError(false);
    try {
      let more: ListingCard[];
      if (replay.current) {
        if (replay.current.done) return;
        const page = await searchListings({ sort: 'new', offset: replay.current.offset });
        replay.current.offset += page.length;
        if (!page.length) replay.current.done = true;
        more = shuffle(page.filter((c) => !seen.current.includes(c.id)));
      } else {
        more = await fetchFeed(seen.current);
      }
      more.forEach((c) => seen.current.push(c.id));
      setCards((prev) => (reset ? more : [...prev, ...more.filter((c) => !prev.some((p) => p.id === c.id))]));
    } catch {
      setError(true);
    } finally {
      loadingMore.current = false;
      setLoading(false);
    }
  }, []);

  const startReplay = useCallback(() => {
    track('feed_replay', {});
    seen.current = [];
    replay.current = { offset: 0, done: false };
    setHistory([]);
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    setLoading(true);
    setHistory([]);
    load(true);
    // reload after sign-in and after the questionnaire, which seeds the feed preferences
  }, [load, session?.user.id, profile?.onboarding_status]);

  const onSwiped = useCallback(
    (card: ListingCard, action: DeckAction) => {
      setCards((prev) => {
        const rest = prev.filter((c) => c.id !== card.id);
        if (rest.length < 4) load();
        return rest;
      });
      setHistory((h) => [...h.slice(-19), { card, action }]);
      // In the database a like is stored as direction 'up' (it adds the bouquet to favorites), a dislike as 'left'.
      const direction = action === 'like' ? 'up' : 'left';
      track('swipe', { direction, listing_id: card.id });
      if (session) recordSwipe(card.id, direction).catch(() => undefined);
      if (action === 'like') {
        if (!session) router.push('/auth');
        else track('favorite_added', { listing_id: card.id, source: 'swipe' });
      }
    },
    [load, session],
  );

  const top = cards[0];
  const last = history[history.length - 1];

  const onUndo = useCallback(() => {
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setCards((prev) => [last.card, ...prev.filter((c) => c.id !== last.card.id)]);
    track('swipe_undone', { listing_id: last.card.id, action: last.action });
    // Undoing a like also takes the bouquet out of favorites.
    if (last.action === 'like' && session) {
      toggleFavorite(last.card.id)
        .then((isFav) => (isFav ? toggleFavorite(last.card.id) : false))
        .catch(() => undefined);
    }
  }, [last, session]);

  const onBuy = useCallback(() => {
    if (!top) return;
    track('listing_opened', { listing_id: top.id, source: 'feed_buy' });
    setOpened(top);
  }, [top]);
  // Swipe up on the card: same as the «Купить» button.
  const onSwipeBuy = useCallback((card: ListingCard) => {
    track('swipe', { direction: 'buy', listing_id: card.id });
    track('listing_opened', { listing_id: card.id, source: 'swipe_up' });
    setOpened(card);
  }, []);

  const onShare = useCallback(async () => {
    if (!top) return;
    if (!session) return router.push('/auth');
    try {
      const r = await shareLink('listing', top.id, `${top.title} — ${formatMoney(top.price_minor)}`);
      if (r === 'copied') setNote('Ссылка скопирована');
    } catch {
      setNote('Не получилось создать ссылку');
    }
  }, [top, session]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2500);
    return () => clearTimeout(t);
  }, [note]);

  const onOpen = useCallback((card: ListingCard) => {
    track('listing_opened', { listing_id: card.id, source: 'feed' });
    openProgress.value = 0;
    setShown((s) => (s?.id === card.id ? s : { id: card.id, index: 0 }));
    setOpened(card);
  }, [openProgress]);

  return (
    <Screen padded={false}>
      <View style={styles.header}>
        <BrandLogo />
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

      <View style={styles.pad}>
        <HeartBanner />
      </View>

      <View style={styles.body} onLayout={(e) => setBodySize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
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
            text={replay.current ? 'Это были все букеты. Загляните позже, появятся новые.' : 'Можно посмотреть все букеты заново.'}
            action={{ title: 'Смотреть заново', onPress: startReplay }}
            secondary={history.length ? { title: 'Вернуть последний', onPress: onUndo } : undefined}
          />
        ) : (
          <SwipeDeck ref={deck} cards={cards} onSwiped={onSwiped} onOpen={onOpen} onBuy={onSwipeBuy} shown={shown} onPhoto={(c, index) => setShown({ id: c.id, index })} />
        )}
        {cards.length > 0 && !loading ? (
          <Animated.View style={[styles.actions, actionsStyle]} pointerEvents={opened ? 'none' : 'box-none'}>
            {note ? (
              <Text variant="caption" tone="muted" style={styles.note}>
                {note}
              </Text>
            ) : null}
            {/* «Вернуть» mirrors the share button so «Купить» stays exactly in the middle. */}
            {last ? (
              <RoundButton icon="arrow-undo" label="Вернуть предыдущий букет" small onPress={onUndo} />
            ) : (
              <View style={styles.small} />
            )}
            <RoundButton icon="close" label="Не нравится" onPress={() => deck.current?.swipe('skip')} />
            <RoundButton icon="bag-handle" label="Купить" primary onPress={onBuy} />
            <RoundButton icon="heart" label="Нравится, в избранное" onPress={() => deck.current?.swipe('like')} />
            <RoundButton icon="share-outline" label="Поделиться" small onPress={onShare} />
          </Animated.View>
        ) : null}
        {opened && bodySize.h > 0 ? (
          <ListingDetail
            key={opened.id}
            id={opened.id}
            initial={opened}
            photoIndex={shown?.id === opened.id ? shown.index : 0}
            onPhotoIndex={(index) => setShown({ id: opened.id, index })}
            onClose={() => setOpened(null)}
            inline={{ progress: openProgress, width: bodySize.w, height: bodySize.h }}
          />
        ) : null}
      </View>
      <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
    </Screen>
  );
}

function RoundButton({
  icon,
  label,
  primary,
  small,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  primary?: boolean;
  small?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        primary && styles.roundPrimary,
        small && styles.small,
        pressed && { transform: [{ scale: 0.94 }] },
      ]}>
      <Ionicons name={icon} size={small ? 20 : primary ? 30 : 26} color={primary ? colors.accentText : colors.text} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg, paddingHorizontal: space.xl, paddingTop: space.lg },
  pad: { paddingHorizontal: space.xl },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: 999,
  },
  body: { flex: 1, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { zIndex: 2, position: 'absolute', left: 0, right: 0, bottom: space.lg, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.lg },
  note: { position: 'absolute', top: -space.xs, alignSelf: 'center' },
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
  roundPrimary: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accent, borderColor: colors.accent },
  small: { width: 48, height: 48, borderRadius: 24 },
}));

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
