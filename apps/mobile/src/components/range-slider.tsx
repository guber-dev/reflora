// Two-thumb price slider (design kit 04 · filters, «Бюджет»). Values snap to `step`; onChange fires while dragging.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { makeStyles } from '@/theme/theme';

const THUMB = 28;

type Props = {
  min: number;
  max: number;
  step: number;
  low: number;
  high: number;
  onChange: (low: number, high: number) => void;
};

export function RangeSlider({ min, max, step, low, high, onChange }: Props) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const track = useSharedValue(0);
  const lo = useSharedValue(0);
  const hi = useSharedValue(0);
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);

  // Follow outside changes (reset, new bounds) unless a thumb is under the finger.
  useEffect(() => {
    const w = Math.max(0, width - THUMB);
    track.value = w;
    if (dragging.value || max <= min) return;
    lo.value = ((low - min) / (max - min)) * w;
    hi.value = ((high - min) / (max - min)) * w;
  }, [width, low, high, min, max, track, lo, hi, dragging]);

  const valueAt = (px: number) => {
    'worklet';
    if (track.value <= 0) return min;
    const raw = min + (px / track.value) * (max - min);
    return Math.min(max, Math.max(min, Math.round(raw / step) * step));
  };
  const report = () => {
    'worklet';
    scheduleOnRN(onChange, valueAt(lo.value), valueAt(hi.value));
  };

  const lowPan = usePanGesture({
    hitSlop: { top: 14, bottom: 14, left: 10, right: 10 },
    onActivate: () => {
      'worklet';
      dragging.value = true;
      start.value = lo.value;
    },
    onUpdate: (e) => {
      'worklet';
      lo.value = Math.min(hi.value, Math.max(0, start.value + e.translationX));
      report();
    },
    onDeactivate: () => {
      'worklet';
      dragging.value = false;
      report();
    },
  });
  const highPan = usePanGesture({
    hitSlop: { top: 14, bottom: 14, left: 10, right: 10 },
    onActivate: () => {
      'worklet';
      dragging.value = true;
      start.value = hi.value;
    },
    onUpdate: (e) => {
      'worklet';
      hi.value = Math.max(lo.value, Math.min(track.value, start.value + e.translationX));
      report();
    },
    onDeactivate: () => {
      'worklet';
      dragging.value = false;
      report();
    },
  });

  const fill = useAnimatedStyle(() => ({ left: lo.value + THUMB / 2, width: Math.max(0, hi.value - lo.value) }));
  const lowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lo.value }] }));
  const highStyle = useAnimatedStyle(() => ({ transform: [{ translateX: hi.value }] }));

  return (
    <View style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.rail} />
      <Animated.View style={[styles.fill, fill]} />
      <GestureDetector gesture={lowPan}>
        <Animated.View style={[styles.thumb, lowStyle]} accessibilityRole="adjustable" accessibilityLabel="Бюджет от" />
      </GestureDetector>
      <GestureDetector gesture={highPan}>
        <Animated.View style={[styles.thumb, highStyle]} accessibilityRole="adjustable" accessibilityLabel="Бюджет до" />
      </GestureDetector>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { height: THUMB + 8, justifyContent: 'center' },
  rail: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: colors.border },
  fill: { position: 'absolute', height: 4, borderRadius: 2, backgroundColor: colors.brand },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.brand,
    shadowColor: colors.text,
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
}));
