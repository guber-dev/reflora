import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Text } from '@/components/ui';
import { t } from '@/lib/i18n';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

/**
 * Full-screen photo viewer: swipe between photos, pinch or double-tap to zoom,
 * drag a zoomed photo around, swipe down to close. `urls` are full image URLs.
 */
export function PhotoViewer({
  urls,
  index,
  visible,
  onClose,
}: {
  urls: string[];
  index: number;
  visible: boolean;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(index);
  const [zoomed, setZoomed] = useState(false);
  const pager = useRef<ScrollViewInstance>(null);
  // Swipe-down-to-close: the photo follows the finger and the black backdrop fades.
  const drop = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    drop.value = 0;
    setPage(index);
    setZoomed(false);
    // jump to the tapped photo once the pager is laid out
    requestAnimationFrame(() => pager.current?.scrollTo({ x: index * width, animated: false }));
  }, [visible, index, width, drop]);

  const dismiss = usePanGesture({
    enabled: !zoomed,
    activeOffsetY: [-12, 12],
    failOffsetX: [-14, 14],
    onUpdate: (e) => {
      'worklet';
      drop.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (drop.value > 120 || e.velocityY > 900) {
        drop.value = withTiming(height, { duration: 180 }, (done) => {
          if (done) scheduleOnRN(onClose);
        });
      } else {
        drop.value = withSpring(0);
      }
    },
  });
  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(drop.value, [0, height * 0.6], [1, 0.2], 'clamp') }));
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value }] }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait']}>
      {/* Modals render outside the app's root, so gestures need their own root view. */}
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.black, backdrop]} />
        <GestureDetector gesture={dismiss}>
          <Animated.View style={[styles.fill, lift]}>
            <ScrollView
              ref={pager}
              horizontal
              pagingEnabled
              scrollEnabled={!zoomed && urls.length > 1}
              showsHorizontalScrollIndicator={false}
              contentOffset={{ x: index * width, y: 0 }}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
              onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
              scrollEventThrottle={64}>
              {urls.map((u, i) => (
                <ZoomableImage key={u + i} uri={u} width={width} height={height} active={i === page} onZoomChange={setZoomed} />
              ))}
            </ScrollView>
          </Animated.View>
        </GestureDetector>

        <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
          <View style={styles.topRow} pointerEvents="box-none">
            <Text variant="label" style={styles.counter}>
              {urls.length > 1 ? `${page + 1} / ${urls.length}` : ''}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Закрыть')} onPress={onClose} style={styles.close} hitSlop={8}>
              <Ionicons name="close" size={26} color="#fff" />
            </Pressable>
          </View>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomableImage({
  uri,
  width,
  height,
  active,
  onZoomChange,
}: {
  uri: string;
  width: number;
  height: number;
  active: boolean;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const [zoomed, setZoomedLocal] = useState(false);

  function report(z: boolean) {
    setZoomedLocal(z);
    onZoomChange(z);
  }

  // Leaving a photo resets its zoom.
  useEffect(() => {
    if (active) return;
    scale.value = 1;
    savedScale.value = 1;
    tx.value = ty.value = savedTx.value = savedTy.value = 0;
    setZoomedLocal(false);
  }, [active, scale, savedScale, tx, ty, savedTx, savedTy]);

  function clamp(v: number, s: number, size: number) {
    'worklet';
    const max = Math.max(0, (size * s - size) / 2);
    return Math.min(max, Math.max(-max, v));
  }

  function reset() {
    'worklet';
    scale.value = withTiming(1);
    savedScale.value = 1;
    tx.value = withTiming(0);
    ty.value = withTiming(0);
    savedTx.value = 0;
    savedTy.value = 0;
    scheduleOnRN(report, false);
  }

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      scale.value = Math.min(MAX_SCALE, Math.max(0.8, savedScale.value * e.scale));
      tx.value = clamp(savedTx.value, scale.value, width);
      ty.value = clamp(savedTy.value, scale.value, height);
    },
    onDeactivate: () => {
      'worklet';
      if (scale.value < 1.05) {
        reset();
        return;
      }
      savedScale.value = scale.value;
      savedTx.value = tx.value;
      savedTy.value = ty.value;
      scheduleOnRN(report, true);
    },
  });

  // Dragging only while zoomed; otherwise horizontal swipes go to the pager.
  const pan = usePanGesture({
    enabled: zoomed,
    onUpdate: (e) => {
      'worklet';
      tx.value = clamp(savedTx.value + e.translationX, scale.value, width);
      ty.value = clamp(savedTy.value + e.translationY, scale.value, height);
    },
    onDeactivate: () => {
      'worklet';
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      if (savedScale.value > 1) {
        reset();
      } else {
        scale.value = withTiming(DOUBLE_TAP_SCALE);
        savedScale.value = DOUBLE_TAP_SCALE;
        scheduleOnRN(report, true);
      }
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ width, height }, style]}>
          <Image source={{ uri }} style={{ width, height }} contentFit="contain" cachePolicy="memory-disk" transition={120} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  black: { backgroundColor: '#000' },
  fill: { flex: 1 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  counter: { color: '#fff' },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
