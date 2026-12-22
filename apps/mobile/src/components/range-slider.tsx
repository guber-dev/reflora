// Two-thumb price slider (design kit 04 · filters, «Бюджет»). Values snap to `step`; onChange fires while dragging.
// The whole track takes the touch (plain responder, no gesture handler): the finger moves the nearest thumb,
// both ways, and a tap on the track jumps the nearest thumb there. Positions come from the props only.
import { useRef, useState } from 'react';
import { type GestureResponderEvent, View, type ViewInstance } from 'react-native';

import { makeStyles } from '@/theme/theme';
import { t } from '@/lib/i18n';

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
  const box = useRef<ViewInstance>(null);
  const originX = useRef(0);
  /** Which thumb the finger holds; 'either' while both sit on the same spot and the direction is unknown. */
  const held = useRef<'lo' | 'hi' | 'either' | null>(null);
  const startX = useRef(0);

  const track = Math.max(0, width - THUMB);
  const span = Math.max(1, max - min);
  const toPx = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / span) * track;
  const toValue = (px: number) => {
    const raw = min + (Math.min(track, Math.max(0, px)) / Math.max(1, track)) * span;
    return Math.min(max, Math.max(min, Math.round(raw / step) * step));
  };
  const loPx = toPx(low);
  const hiPx = toPx(high);

  const fingerPx = (e: GestureResponderEvent) => e.nativeEvent.pageX - originX.current - THUMB / 2;

  const move = (px: number) => {
    const v = toValue(px);
    if (held.current === 'lo') onChange(Math.min(v, high), high);
    else if (held.current === 'hi') onChange(low, Math.max(v, low));
  };

  const grant = (pageX: number) => {
    const px = pageX - originX.current - THUMB / 2;
    startX.current = pageX;
    if (Math.abs(loPx - hiPx) < 2) held.current = px < loPx - 4 ? 'lo' : px > hiPx + 4 ? 'hi' : 'either';
    else held.current = Math.abs(px - loPx) <= Math.abs(px - hiPx) ? 'lo' : 'hi';
    if (held.current !== 'either') move(px);
  };

  return (
    <View
      ref={box}
      style={styles.root}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
        box.current?.measureInWindow((x) => {
          originX.current = x;
        });
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        // the sheet may have scrolled or slid in since layout: measure again before using pageX
        const pageX = e.nativeEvent.pageX;
        box.current?.measureInWindow((x) => {
          originX.current = x;
          grant(pageX);
        });
      }}
      onResponderMove={(e) => {
        if (held.current === 'either') {
          const dx = e.nativeEvent.pageX - startX.current;
          if (Math.abs(dx) < 3) return;
          held.current = dx > 0 ? 'hi' : 'lo';
        }
        move(fingerPx(e));
      }}
      onResponderRelease={() => {
        held.current = null;
      }}
      onResponderTerminate={() => {
        held.current = null;
      }}
      accessibilityRole="adjustable"
      accessibilityLabel={t('Бюджет')}>
      <View style={styles.rail} pointerEvents="none" />
      <View style={[styles.fill, { left: loPx + THUMB / 2, width: Math.max(0, hiPx - loPx) }]} pointerEvents="none" />
      <View style={[styles.thumb, { transform: [{ translateX: loPx }] }]} pointerEvents="none" />
      <View style={[styles.thumb, { transform: [{ translateX: hiPx }] }]} pointerEvents="none" />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { height: THUMB + 16, justifyContent: 'center' },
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
