import Ionicons from '@expo/vector-icons/Ionicons';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { BouquetPhoto, gradient, prefetchPhotos } from '@/components/bouquet-photo';
import { StoryBars } from '@/components/story-media';
import { Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { formatMoney } from '@/lib/format';
import type { ListingCard } from '@/lib/listings';
import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

/** What a swipe means: right = like (goes to favorites), left = dislike (skip), up = buy (opens the bouquet, the card stays). */
export type DeckAction = 'like' | 'skip';
export type SwipeDeckHandle = { swipe: (action: DeckAction) => void };

const THRESHOLD_X = 110;
const THRESHOLD_Y = 100;
/** Cards kept mounted under the top one, so their photos are decoded before they surface. */
const STACK = 3;
/** Bottom strip of the card (action buttons + margin): a tap there never opens the bouquet, so a miss next to a button does nothing. */
const SAFE_ZONE = 76 + 16 * 2 + 12;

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
};

/**
 * Top card follows the finger horizontally: right = like (favorites), left = dislike.
 * Every card is keyed by its id and owns its own position, so when the top card leaves
 * the next one is promoted in place (no remount, no photo reload, no snap-back frame).
 */
export const SwipeDeck = forwardRef<SwipeDeckHandle, DeckProps>(function SwipeDeck({ cards, onSwiped, onOpen, onBuy, shown, onPhoto }, ref) {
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
>(function DeckCard({ card, depth, drag, onSwiped, onOpen, onBuy, photoIndex, onPhoto }, ref) {
  const styles = useStyles();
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
      y.value = e.translationY * 0.25;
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
          { rotate: `${interpolate(x.value, [-width, 0, width], [-14, 0, 14])}deg` },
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
              inner element on web/Telegram, which made edge taps open the bouquet. The bottom strip
              (action buttons) has no zone, so a miss next to a button does nothing. */}
          {isTop ? (
            <View style={[StyleSheet.absoluteFill, { bottom: SAFE_ZONE, flexDirection: 'row' }]}>
              <Pressable
                style={{ flex: 3 }}
                onPress={() => tap(last > 0 ? 'prev' : 'open')}
                accessibilityLabel="Предыдущее фото"
              />
              <Pressable style={{ flex: 4 }} onPress={() => tap('open')} accessibilityLabel={`Открыть: ${card.title}`} />
              <Pressable
                style={{ flex: 3 }}
                onPress={() => tap(last > 0 ? 'next' : 'open')}
                accessibilityLabel="Следующее фото"
              />
            </View>
          ) : null}
        </View>
        {isTop ? (
          <>
            <Animated.View style={[styles.stamp, styles.stampLike, likeStyle]} pointerEvents="none">
              <Text variant="label" style={styles.stampTextDark}>НРАВИТСЯ ♥</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampSkip, skipStyle]} pointerEvents="none">
              <Text variant="label">НЕ НРАВИТСЯ</Text>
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
    <View style={styles.info}>
      <View style={styles.priceRow}>
        <Text variant="title" style={styles.onPhoto}>{formatMoney(card.price_minor)}</Text>
        {discount > 0 && card.old_price_minor ? (
          <Text variant="body" style={[styles.onPhotoSoft, styles.oldPrice]}>{formatMoney(card.old_price_minor)}</Text>
        ) : null}
        {discount > 0 ? (
          <View style={styles.discount}>
            <Text variant="caption" style={styles.stampTextDark}>−{discount}%</Text>
          </View>
        ) : null}
      </View>
      <Text variant="heading" numberOfLines={1} style={styles.onPhoto}>{card.title}</Text>
      <View style={styles.meta}>
        <Ionicons name="storefront-outline" size={14} color="rgba(255,255,255,0.9)" />
        <Text variant="label" numberOfLines={1} style={[styles.onPhotoSoft, styles.metaText]}>
          {card.seller_name}
        </Text>
        {card.seller_verified ? <VerifiedBadge size={14} /> : null}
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
          <Text variant="caption" style={styles.stampTextDark}>ТЕСТ</Text>
        </View>
      ) : null}
      <StoryBars total={card.photos.length + (card.video ? 1 : 0)} index={photoIndex} />
      <CardInfo card={card} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  deck: { flex: 1 },
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', backgroundColor: colors.surface },
  face: { flex: 1 },
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.xl,
    paddingTop: 110,
    // Room for the action buttons (76px) that overlay the photo, plus their bottom margin.
    paddingBottom: 76 + space.lg * 2,
    gap: space.xs,
    ...gradient('linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.9))', 'transparent'),
  },
  // Always light text with a shadow: the card sits on a photo in both themes.
  onPhoto: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  onPhotoSoft: { color: 'rgba(255,255,255,0.88)', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  oldPrice: { textDecorationLine: 'line-through' },
  discount: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { flexShrink: 1 },
  demo: {
    position: 'absolute',
    top: space.lg,
    left: space.lg,
    backgroundColor: colors.warning,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 4,
  },
  stamp: { position: 'absolute', top: space.xxl, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  stampLike: { left: space.xl, backgroundColor: colors.accent, transform: [{ rotate: '-12deg' }] },
  stampSkip: { right: space.xl, backgroundColor: colors.surfaceRaised, transform: [{ rotate: '12deg' }] },
  stampTextDark: { color: colors.accentText },
}));
