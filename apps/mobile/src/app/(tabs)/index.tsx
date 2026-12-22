import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated';

import { CitySheet } from '@/components/city-sheet';
import { EmptyState } from '@/components/empty-state';
import { HeartBanner } from '@/components/heart-banner';
import { ListingDetail } from '@/components/listing-detail';
import { type DeckAction, SwipeDeck, type SwipeDeckHandle } from '@/components/swipe-deck';
import { Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { activePool, filtersActive, matchesFilters, useFeedFilters } from '@/lib/feed-filters';
import { formatMoney } from '@/lib/format';
import { fetchFeed, type ListingCard, recordSwipe, searchListings, toggleFavorite, withStats } from '@/lib/listings';
import { shareLink } from '@/lib/share';
import { useTabBar, useTabBarSpace } from '@/lib/tab-bar';
import { makeStyles, useColors } from '@/theme/theme';
import { useT } from '@/lib/i18n';

const HINT_KEY = 'reflora.swipeHintSeen';

export default function FeedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile } = useAuth();
  const t = useT();
  const tabBar = useTabBar();
  const barSpace = useTabBarSpace();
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
  /** One-time swipe demo instead of like/skip buttons: shown until the first real swipe. */
  const [hint, setHint] = useState(false);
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
  const filters = useFeedFilters();
  const filtered = filtersActive(filters);
  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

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
      const f = filtersRef.current;
      if (filtersActive(f)) {
        // Filtered feed: matching bouquets from the whole catalogue, affordable first, random inside a price tier.
        const all = await activePool(reset);
        more = shuffleByTier(all.filter((c) => matchesFilters(c, f) && !seen.current.includes(c.id))).slice(0, 20);
      } else if (replay.current) {
        if (replay.current.done) return;
        const page = await searchListings({ sort: 'new', offset: replay.current.offset });
        replay.current.offset += page.length;
        if (!page.length) replay.current.done = true;
        more = shuffleByTier(page.filter((c) => !seen.current.includes(c.id)));
      } else {
        more = await fetchFeed(seen.current);
      }
      more.forEach((c) => seen.current.push(c.id));
      setCards((prev) => (reset ? more : [...prev, ...more.filter((c) => !prev.some((p) => p.id === c.id))]));
      // Seen / liked counters arrive a moment later and are merged into the cards already shown.
      withStats(more)
        .then((withCounts) => {
          const by = new Map(withCounts.map((c) => [c.id, c]));
          setCards((prev) => prev.map((c) => (by.has(c.id) && c.views == null ? { ...c, ...pick(by.get(c.id)!) } : c)));
        })
        .catch(() => undefined);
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
    AsyncStorage.getItem(HINT_KEY)
      .then((v) => setHint(!v))
      .catch(() => undefined);
  }, []);

  const hintSeen = useCallback(() => {
    setHint(false);
    AsyncStorage.setItem(HINT_KEY, '1').catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(hintSeen, 6000);
    return () => clearTimeout(t);
  }, [hint, hintSeen]);

  useEffect(() => {
    setLoading(true);
    setHistory([]);
    load(true);
    // reload after sign-in and after the questionnaire, which seeds the feed preferences
  }, [load, session?.user.id, profile?.onboarding_status, filters]);

  const onSwiped = useCallback(
    (card: ListingCard, action: DeckAction) => {
      hintSeen();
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
    [load, session, hintSeen],
  );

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

  // Swipe up on the card or the bag button on the photo: open the bouquet to order it.
  const onBuy = useCallback((card: ListingCard) => {
    track('listing_opened', { listing_id: card.id, source: 'feed_buy' });
    openProgress.value = 0;
    setShown((s) => (s?.id === card.id ? s : { id: card.id, index: 0 }));
    setOpened(card);
  }, [openProgress]);

  const onShare = useCallback(async (card: ListingCard) => {
    if (!session) return router.push('/auth');
    try {
      const r = await shareLink('listing', card.id, `${card.title} — ${formatMoney(card.price_minor)}`);
      if (r === 'copied') setNote(t('Ссылка скопирована'));
    } catch {
      setNote(t('Не получилось создать ссылку'));
    }
  }, [session]);

  // The open bouquet takes the whole screen down to the bottom edge: the tab bar slides away
  // and its «Заказать» button sits where the bar was. Closing the bouquet brings the bar back.
  const { setHidden } = tabBar;
  useEffect(() => {
    setHidden(!!opened);
  }, [opened, setHidden]);
  useEffect(() => () => setHidden(false), [setHidden]);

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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Город: Бишкек')}
          onPress={() => setCityOpen(true)}
          hitSlop={8}
          style={({ pressed }) => [styles.city, pressed && { opacity: 0.7 }]}>
          <Ionicons name="location-outline" size={21} color={colors.brand} />
          <Text style={styles.cityText}>{t('Бишкек')}</Text>
          <Ionicons name="chevron-down" size={16} color={colors.text} />
        </Pressable>
        <View style={styles.tools}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Фильтры ленты')}
          onPress={() => router.push('/feed-filters')}
          hitSlop={8}
          style={({ pressed }) => [styles.bell, filtered && styles.tinted, pressed && { opacity: 0.7 }]}>
          <Ionicons name="options-outline" size={23} color={filtered ? colors.brand : colors.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Уведомления')}
          onPress={() => router.push(session ? '/notifications' : '/auth')}
          hitSlop={8}
          style={({ pressed }) => [styles.bell, pressed && { opacity: 0.7 }]}>
          <Ionicons name="notifications-outline" size={24} color={colors.text} />
        </Pressable>
        </View>
      </View>

      <View style={styles.pad}>
        <HeartBanner />
      </View>

      <View style={[styles.body, { paddingBottom: barSpace + 8 }]} onLayout={(e) => setBodySize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : error ? (
          <EmptyState icon="cloud-offline" title={t('Не удалось загрузить')} text={t('Проверьте интернет и попробуйте ещё раз.')} />
        ) : cards.length === 0 && filtered ? (
          <EmptyState
            icon="options-outline"
            title={history.length ? t('Подходящие букеты закончились') : t('Нет подходящих подарков')}
            text={t('Попробуйте изменить бюджет, магазин или состав')}
            action={{ title: t('Открыть фильтры'), href: '/feed-filters' }}
            secondary={history.length ? { title: t('Смотреть заново'), onPress: () => { setLoading(true); load(true); } } : undefined}
          />
        ) : cards.length === 0 ? (
          <EmptyState
            icon="flower"
            title={t('Вы посмотрели все букеты')}
            text={replay.current ? t('Это были все букеты. Загляните позже, появятся новые.') : t('Можно посмотреть все букеты заново.')}
            action={{ title: t('Смотреть заново'), onPress: startReplay }}
            secondary={history.length ? { title: t('Вернуть последний'), onPress: onUndo } : undefined}
          />
        ) : (
          <SwipeDeck
            ref={deck}
            cards={cards}
            onSwiped={onSwiped}
            onOpen={onOpen}
            onBuy={onBuy}
            onShare={onShare}
            onUndo={last ? onUndo : undefined}
            hint={hint && !opened}
            shown={shown}
            onPhoto={(c, index) => setShown({ id: c.id, index })}
          />
        )}
        {note ? (
          <View style={styles.toast} pointerEvents="none">
            <Text variant="caption" style={styles.toastText}>{note}</Text>
          </View>
        ) : null}
        {hint && !loading && cards.length > 0 && !opened ? (
          <Animated.View entering={FadeIn.delay(500)} exiting={FadeOut} style={styles.hint} pointerEvents="none">
            <Ionicons name="hand-left-outline" size={20} color="#FFFFFF" />
            <Text variant="label" style={styles.toastText}>{t('Вправо в вишлист, влево пропустить')}</Text>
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
            onClosing={() => setHidden(false)}
            inline={{ progress: openProgress, width: bodySize.w, height: bodySize.h, cardHeight: bodySize.h - barSpace - 8 }}
          />
        ) : null}
      </View>
      <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingLeft: 16, paddingRight: 10 },
  pad: { paddingHorizontal: 14 },
  city: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 44 },
  cityText: { fontSize: 20, lineHeight: 24, fontWeight: '700', letterSpacing: -0.6, includeFontPadding: false },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  tinted: { backgroundColor: colors.accentSoft },
  body: { flex: 1, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', top: 76, alignSelf: 'center', zIndex: 3, backgroundColor: 'rgba(24,10,16,0.72)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7 },
  toastText: { color: '#FFFFFF' },
  hint: {
    position: 'absolute',
    top: '42%',
    alignSelf: 'center',
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(24,10,16,0.72)',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
}));

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Random order inside each price tier; affordable bouquets stay ahead of dearer ones. */
function shuffleByTier(items: ListingCard[]): ListingCard[] {
  return shuffle(items).sort((a, b) => (a.price_tier ?? 0) - (b.price_tier ?? 0));
}

function pick(c: ListingCard) {
  return { views: c.views, likes: c.likes };
}
