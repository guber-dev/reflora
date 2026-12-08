import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { subscribeToast } from '@/lib/toast';
import { useColors } from '@/theme/theme';

export function ToastHost() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      subscribeToast((m) => {
        setMessage(m);
        if (timer.current) clearTimeout(timer.current);
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
        timer.current = setTimeout(() => {
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMessage(null));
        }, 1800);
      }),
    [opacity],
  );

  if (!message) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 90 }]}>
      <Animated.View style={[styles.pill, { opacity, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Text variant="label">{message}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  pill: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
});
