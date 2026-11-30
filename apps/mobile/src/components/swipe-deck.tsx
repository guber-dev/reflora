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
import { Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import type { ListingCard, SwipeDirection } from '@/lib/listings';
import { colors, radius, space } from '@/theme/tokens';

export type SwipeDeckHandle = { swipe: (dir: SwipeDirection) => void };

const THRESHOLD_X = 110;
const THRESHOLD_Y = 120;
/** Cards kept mounted under the top one, so their photos are decoded before they surface. */
const STACK = 3;

type DeckProps = {
  cards: ListingCard[];
  onSwiped: (card: ListingCard, dir: SwipeDirection) => void;
  onOpen: (card: ListingCard) => void;
};

/**
 * Top card follows the finger: left = skip, up = save, right = buy.
 * Every card is keyed by its id and owns its own position, so when the top card leaves
 * the next one is promoted in place (no remount, no photo reload, no snap-back frame).
 */
export const SwipeDeck = forwardRef<SwipeDeckHandle, DeckProps>(function SwipeDeck({ cards, onSwiped, onOpen }, ref) {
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
            onOpen={onOpen}
          />
        ))
        .reverse()}
    </View>
  );
});

type CardHandle = { fly: (dir: SwipeDirection) => void };

const DeckCard = forwardRef<
  CardHandle,
  { card: ListingCard; depth: number; drag: SharedValue<number> } & Omit<DeckProps, 'cards'>
>(function DeckCard({ card, depth, drag, onSwiped, onOpen }, ref) {
  const { width, height } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const isTop = depth === 0;
  const gone = useRef(false);

  function finish(dir: SwipeDirection) {
    if (gone.current) return;
    gone.current = true;
    onSwiped(card, dir);
  }

  function fly(dir: SwipeDirection) {
    'worklet';
    const tx = dir === 'left' ? -width * 1.4 : dir === 'right' ? width * 1.4 : x.value;
    const ty = dir === 'up' ? -height : y.value;
    drag.value = withTiming(1, { duration: 220 });
    x.value = withTiming(tx, { duration: 220 });
    y.value = withTiming(ty, { duration: 220 }, (done) => {
      if (done) scheduleOnRN(finish, dir);
    });
  }

  useImperativeHandle(ref, () => ({ fly: (dir) => fly(dir) }));

  const pan = usePanGesture({
    enabled: isTop,
    onUpdate: (e) => {
      'worklet';
      x.value = e.translationX;
      y.value = e.translationY;
      drag.value = Math.min(1, (Math.abs(e.translationX) + Math.abs(e.translationY)) / THRESHOLD_X);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationX > THRESHOLD_X || e.velocityX > 900) fly('right');
      else if (e.translationX < -THRESHOLD_X || e.velocityX < -900) fly('left');
      else if (e.translationY < -THRESHOLD_Y || e.velocityY < -900) fly('up');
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
  const saveStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [-THRESHOLD_Y, -20], [1, 0], 'clamp') }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, cardStyle]} pointerEvents={isTop ? 'auto' : 'none'}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onOpen(card)}
          disabled={!isTop}
          accessibilityElementsHidden={!isTop}
          importantForAccessibility={isTop ? 'auto' : 'no-hide-descendants'}
          accessibilityLabel={`Открыть: ${card.title}`}>
          <CardFace card={card} />
        </Pressable>
        {isTop ? (
          <>
            <Animated.View style={[styles.stamp, styles.stampBuy, likeStyle]} pointerEvents="none">
              <Text variant="label" style={styles.stampTextDark}>КУПИТЬ</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampSkip, skipStyle]} pointerEvents="none">
              <Text variant="label">ДАЛЬШЕ</Text>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampSave, saveStyle]} pointerEvents="none">
              <Text variant="label" style={styles.stampTextDark}>В ИЗБРАННОЕ</Text>
            </Animated.View>
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
});

function CardFace({ card }: { card: ListingCard }) {
  const discount = card.old_price_minor ? Math.round((1 - card.price_minor / card.old_price_minor) * 100) : 0;
  return (
    <View style={styles.face}>
      <BouquetPhoto card={card} fade={false} />
      {card.seller_is_demo ? (
        <View style={styles.demo}>
          <Text variant="caption" style={styles.stampTextDark}>ТЕСТ</Text>
        </View>
      ) : null}
      <View style={styles.info}>
        <View style={styles.priceRow}>
          <Text variant="title">{formatMoney(card.price_minor)}</Text>
          {discount > 0 ? (
            <View style={styles.discount}>
              <Text variant="caption" style={styles.stampTextDark}>−{discount}%</Text>
            </View>
          ) : null}
        </View>
        <Text variant="heading" numberOfLines={1}>{card.title}</Text>
        <View style={styles.meta}>
          <Ionicons name="location-outline" size={13} color={colors.textMuted} />
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {[card.district_name, card.seller_name].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { flex: 1 },
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surface },
  face: { flex: 1 },
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.xl,
    paddingTop: space.xxxl,
    gap: space.xs,
    ...gradient('linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.85))', 'transparent'),
  },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  discount: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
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
  stampBuy: { left: space.xl, backgroundColor: colors.accent, transform: [{ rotate: '-12deg' }] },
  stampSkip: { right: space.xl, backgroundColor: colors.surfaceRaised, transform: [{ rotate: '12deg' }] },
  stampSave: { alignSelf: 'center', left: '30%', backgroundColor: colors.paper },
  stampTextDark: { color: colors.accentText },
});
