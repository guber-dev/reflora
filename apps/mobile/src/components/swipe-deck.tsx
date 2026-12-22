import Ionicons from '@expo/vector-icons/Ionicons';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { BouquetPhoto, gradient, prefetchPhotos } from '@/components/bouquet-photo';
import { StoryBars } from '@/components/story-media';
import { Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { formatMoney } from '@/lib/format';
import { compactCount, type ListingCard } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { t } from '@/lib/i18n';

/** What a swipe means: right = like (goes to favorites), left = dislike (skip), up = buy (opens the bouquet, the card stays). */
export type DeckAction = 'like' | 'skip';
export type SwipeDeckHandle = { swipe: (action: DeckAction) => void };

const THRESHOLD_X = 65; // design kit: past 65 px the choice is made
const THRESHOLD_Y = 100;
/** Cards kept mounted under the top one, so their photos are decoded before they surface. */
const STACK = 3;

type DeckProps = {
  cards: ListingCard[];
  onSwiped: (card: ListingCard, action: DeckAction) => void;
  onOpen: (card: ListingCard) => void;
  /** Swipe up: go to buying this bouquet. */
  onBuy?: (card: ListingCard) => void;
  /** Photo of the opened bouquet the card should show (so closing the details returns to the same photo). */
  shown?: { id: string; index: number } | null;
  /** Tap on the left/right edge of the top card: show another photo. */
  onPhoto?: (card: ListingCard, index: number) => void;
  /** Share button in the top corner of the card. */
  onShare?: (card: ListingCard) => void;
  /** «Вернуть предыдущий» button in the top-left corner; hidden when nothing can be undone. */
  onUndo?: () => void;
  /** Play the one-time swipe demo on the top card. */
  hint?: boolean;
};

/**
 * Top card follows the finger horizontally: right = like (favorites), left = dislike.
 * Every card is keyed by its id and owns its own position, so when the top card leaves
 * the next one is promoted in place (no remount, no photo reload, no snap-back frame).
 */
export const SwipeDeck = forwardRef<SwipeDeckHandle, DeckProps>(function SwipeDeck({ cards, onSwiped, onOpen, onBuy, shown, onPhoto, onShare, onUndo, hint }, ref) {
  const styles = useStyles();
  // Shared drag progress (0..1) of the top card; the card beneath grows with it.
  const drag = useSharedValue(0);
  const topRef = useRef<CardHandle>(null);
  const visible = cards.slice(0, STACK);
  const topId = visible[0]?.id;

  useEffect(() => {
    drag.value = 0;
  }, [topId, drag]);

  useEffect(() => {
    prefetchPhotos(cards.slice(0, STACK + 5));
  }, [cards]);

  useImperativeHandle(ref, () => ({ swipe: (dir) => topRef.current?.fly(dir) }));

  if (!visible.length) return null;

  return (
    <View style={styles.deck}>
      {visible
        .map((card, i) => (
          <DeckCard
            key={card.id}
            ref={i === 0 ? topRef : undefined}
            card={card}
            depth={i}
            drag={drag}
            onSwiped={onSwiped}
            onBuy={onBuy}
            onOpen={onOpen}
            photoIndex={shown?.id === card.id ? shown.index : 0}
            onPhoto={onPhoto}
            onShare={onShare}
            onUndo={onUndo}
            hint={i === 0 && hint}
          />
        ))
        .reverse()}
    </View>
  );
});

type CardHandle = { fly: (action: DeckAction) => void };

const DeckCard = forwardRef<
  CardHandle,
  { card: ListingCard; depth: number; drag: SharedValue<number>; photoIndex: number } & Omit<DeckProps, 'cards' | 'shown'>
>(function DeckCard({ card, depth, drag, onSwiped, onOpen, onBuy, photoIndex, onPhoto, onShare, onUndo, hint }, ref) {
  const styles = useStyles();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Set while the finger drags the card, so the release of a swipe is not taken as a tap
  // (on the web the Pressable underneath otherwise opens the bouquet).
  const dragged = useSharedValue(false);
  const isTop = depth === 0;
  const gone = useRef(false);
  const last = card.photos.length - 1;

  function tap(zone: 'prev' | 'next' | 'open') {
    if (dragged.value || Math.abs(x.value) > 8) return;
    if (zone === 'prev') return onPhoto?.(card, Math.max(0, photoIndex - 1));
    if (zone === 'next') return onPhoto?.(card, Math.min(last, photoIndex + 1));
    onOpen(card);
  }

  function finish(action: DeckAction) {
    if (gone.current) return;
    gone.current = true;
    onSwiped(card, action);
  }

  function fly(action: DeckAction) {
    'worklet';
    const tx = action === 'like' ? width * 1.4 : -width * 1.4;
    drag.value = withTiming(1, { duration: 220 });
    y.value = withTiming(y.value + 40, { duration: 220 });
    x.value = withTiming(tx, { duration: 220 }, (done) => {
      if (done) scheduleOnRN(finish, action);
    });
  }

  useImperativeHandle(ref, () => ({ fly: (action) => fly(action) }));

  // One-time demo: the card leans right (heart), then left (cross), then settles.
  useEffect(() => {
    if (!hint) return;
    x.value = withDelay(
      700,
      withSequence(
        withTiming(80, { duration: 520 }),
        withTiming(80, { duration: 350 }),
        withTiming(-80, { duration: 700 }),
        withTiming(-80, { duration: 350 }),
        withTiming(0, { duration: 480 }),
      ),
    );
  }, [hint, x]);

  const pan = usePanGesture({
    enabled: isTop,
    onBegin: () => {
      'worklet';
      dragged.value = false;
    },
    onUpdate: (e) => {
      'worklet';
      if (Math.abs(e.translationX) > 8 || Math.abs(e.translationY) > 8) dragged.value = true;
      x.value = e.translationX;
      y.value = e.translationY * 0.42;
      drag.value = Math.min(1, Math.abs(e.translationX) / THRESHOLD_X);
    },
    onDeactivate: (e) => {
      'worklet';
      const upward = -e.translationY > THRESHOLD_Y || e.velocityY < -900;
      if (upward && Math.abs(e.translationY) > Math.abs(e.translationX) && onBuy) {
        x.value = withSpring(0);
        y.value = withSpring(0);
        drag.value = withSpring(0);
        scheduleOnRN(onBuy, card);
      } else if (e.translationX > THRESHOLD_X || e.velocityX > 900) fly('like');
      else if (e.translationX < -THRESHOLD_X || e.velocityX < -900) fly('skip');
      else {
        x.value = withSpring(0);
        y.value = withSpring(0);
        drag.value = withSpring(0);
      }
    },
  });

  const cardStyle = useAnimatedStyle(() => {
    if (depth === 0) {
      return {
        opacity: 1,
        transform: [
          { translateX: x.value },
          { translateY: y.value },
          { rotate: `${x.value * 0.055}deg` },
          { scale: 1 },
        ],
      };
    }
    if (depth === 1) {
      return {
        opacity: 0.6 + 0.4 * drag.value,
        transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 0.94 + 0.06 * drag.value }],
      };
    }
    // Deeper cards stay hidden; they are mounted only so their photos are ready.
    return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 0.94 }] };
  }, [depth, width]);
  const likeStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, THRESHOLD_X], [0, 1], 'clamp') }));
  const skipStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-THRESHOLD_X, -20], [1, 0], 'clamp') }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, cardStyle]} pointerEvents={isTop ? 'auto' : 'none'}>
        <View
          style={StyleSheet.absoluteFill}
          accessibilityElementsHidden={!isTop}
          importantForAccessibility={isTop ? 'auto' : 'no-hide-descendants'}>
          <CardFace card={card} photoIndex={photoIndex} />
          {/* Separate tap zones instead of reading touch coordinates: locationX is relative to the
              inner element on web/Telegram, which made edge taps open the bouquet. */}
          {isTop ? (
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
              <Pressable
                style={{ flex: 3 }}
                onPress={() => tap(last > 0 ? 'prev' : 'open')}
                accessibilityLabel={t('Предыдущее фото')}
              />
              <Pressable style={{ flex: 4 }} onPress={() => tap('open')} accessibilityLabel={`${t('Открыть')}: ${card.title}`} />
              <Pressable
                style={{ flex: 3 }}
                onPress={() => tap(last > 0 ? 'next' : 'open')}
                accessibilityLabel={t('Следующее фото')}
              />
            </View>
          ) : null}
        </View>
        {isTop ? (
          <>
            {onShare ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Поделиться букетом')} onPress={() => onShare(card)} style={[styles.glass, styles.share]} hitSlop={6}>
                <Ionicons name="share-outline" size={19} color="#FFFFFF" />
              </Pressable>
            ) : null}
            {card.views != null ? (
              <View style={[styles.glass, styles.stats]} pointerEvents="none">
                <Ionicons name="eye-outline" size={16} color="#FFFFFF" />
                <Text style={styles.statText}>{compactCount(card.views)}</Text>
                <Ionicons name="heart" size={14} color="#FFFFFF" style={styles.statGap} />
                <Text style={styles.statText}>{compactCount(card.likes ?? 0)}</Text>
              </View>
            ) : null}
            {onUndo ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Вернуть предыдущий букет')} onPress={onUndo} style={[styles.glass, styles.undo]} hitSlop={6}>
                <Ionicons name="arrow-undo-outline" size={19} color="#FFFFFF" />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('Заказать')}: ${card.title}`}
              onPress={() => (onBuy ? onBuy(card) : tap('open'))}
              style={[styles.glass, styles.more]}
              hitSlop={6}>
              <Ionicons name="bag-handle-outline" size={23} color="#FFFFFF" />
            </Pressable>
            <Animated.View style={[styles.stamp, styles.stampLike, likeStyle]} pointerEvents="none">
              <Ionicons name="heart" size={46} color={colors.brand} />
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampSkip, skipStyle]} pointerEvents="none">
              <Ionicons name="close" size={50} color="#191719" />
            </Animated.View>
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
});

/** Price, title and shop over the bottom of the card (also drawn by the opening bouquet so the hand-over is seamless). */
export function CardInfo({ card }: { card: ListingCard }) {
  const styles = useStyles();
  const discount = card.old_price_minor ? Math.round((1 - card.price_minor / card.old_price_minor) * 100) : 0;
  return (
    <View style={styles.info} pointerEvents="none">
      <View style={styles.meta}>
        <Text numberOfLines={1} style={[styles.onPhoto, styles.metaText]}>
          {card.seller_name}
        </Text>
        {card.seller_verified ? <VerifiedBadge size={14} /> : null}
      </View>
      <Text numberOfLines={2} style={[styles.onPhoto, styles.title]}>{card.title}</Text>
      <View style={styles.priceRow}>
        <Text style={[styles.onPhoto, styles.price]}>{formatMoney(card.price_minor)}</Text>
        {discount > 0 && card.old_price_minor ? (
          <Text style={[styles.onPhotoSoft, styles.oldPrice]}>{formatMoney(card.old_price_minor)}</Text>
        ) : null}
        {discount > 0 ? (
          <View style={styles.discount}>
            <Text variant="caption" style={styles.stampTextDark}>−{discount}%</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function CardFace({ card, photoIndex }: { card: ListingCard; photoIndex: number }) {
  const styles = useStyles();
  return (
    <View style={styles.face}>
      <BouquetPhoto card={card} index={Math.min(photoIndex, Math.max(0, card.photos.length - 1))} fade={false} />
      {card.seller_is_demo ? (
        <View style={styles.demo}>
          <Text variant="caption" style={styles.stampTextDark}>{t('ТЕСТ')}</Text>
        </View>
      ) : null}
      <StoryBars total={card.photos.length + (card.video ? 1 : 0)} index={photoIndex} />
      <CardInfo card={card} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Full-width card (owner's choice over the kit's 14 px margins and button row): all actions sit on the photo.
  deck: { flex: 1 },
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderRadius: 28,
    backgroundColor: colors.accentSoft,
    transformOrigin: '50% 83%',
  },
  face: { flex: 1 },
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingLeft: 21,
    paddingRight: 76,
    paddingTop: 140,
    paddingBottom: 22,
    ...gradient('linear-gradient(to top, rgba(24,10,16,0.77) 0%, rgba(23,9,14,0.56) 36%, rgba(33,9,15,0) 100%)', 'transparent'),
  },
  // Always light text with a soft shadow: the card sits on a photo in both themes.
  onPhoto: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  onPhotoSoft: { color: 'rgba(255,255,255,0.85)' },
  title: { fontSize: 28, lineHeight: 33, fontWeight: '600', letterSpacing: -1, marginBottom: 6 },
  price: { fontSize: 23, lineHeight: 28, fontWeight: '500', letterSpacing: -0.6 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  oldPrice: { fontSize: 16, textDecorationLine: 'line-through' },
  discount: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 7 },
  metaText: { flexShrink: 1, fontSize: 14.5, letterSpacing: -0.3 },
  demo: {
    position: 'absolute',
    top: 72,
    left: space.lg,
    backgroundColor: colors.warning,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 4,
  },
  glass: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderRadius: 50, borderWidth: 1, borderColor: 'rgba(255,255,255,0.39)' },
  share: { top: 22, right: 15, width: 40, height: 40, backgroundColor: 'rgba(37,25,27,0.26)' },
  // Counters take the top-left corner (design kit), so «вернуть» sits next to «поделиться».
  undo: { top: 22, right: 63, width: 40, height: 40, backgroundColor: 'rgba(37,25,27,0.26)' },
  stats: { top: 25, left: 15, height: 34, flexDirection: 'row', gap: 5, paddingHorizontal: 13, backgroundColor: 'rgba(23,7,9,0.33)' },
  statText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  statGap: { marginLeft: 8 },
  more: { bottom: 22, right: 19, width: 52, height: 52, backgroundColor: 'rgba(255,255,255,0.22)' },
  stamp: {
    position: 'absolute',
    top: '22%',
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 30px rgba(36, 17, 27, 0.16)',
  },
  stampLike: { left: '12%', transform: [{ rotate: '-15deg' }] },
  stampSkip: { right: '12%', transform: [{ rotate: '15deg' }] },
  stampTextDark: { color: colors.accentText },
}));
