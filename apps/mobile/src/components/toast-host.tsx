import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { subscribeToast, type ToastAction } from '@/lib/toast';
import { useColors } from '@/theme/theme';

export function ToastHost() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [action, setAction] = useState<ToastAction | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      subscribeToast((m, a) => {
        setMessage(m);
        setAction(a ?? null);
        if (timer.current) clearTimeout(timer.current);
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
        timer.current = setTimeout(() => {
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMessage(null));
        }, a ? 4000 : 1800);
      }),
    [opacity],
  );

  if (!message) return null;
  const act = () => {
    if (!action) return;
    action.onPress();
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => setMessage(null));
  };
  return (
    <View pointerEvents={action ? 'box-none' : 'none'} style={[styles.wrap, { bottom: insets.bottom + 90 }]}>
      <Animated.View style={[styles.pill, action && styles.withAction, { opacity, backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
        <Text variant="label">{message}</Text>
        {action ? (
          <Pressable accessibilityRole="button" onPress={act} hitSlop={10}>
            <Text variant="label" tone="accent">{action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  withAction: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pill: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
});
