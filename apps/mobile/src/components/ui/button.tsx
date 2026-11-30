import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, View } from 'react-native';

import { colors, radius, space } from '@/theme/tokens';

import { Text } from './text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'light' | 'dark';

export function Button({
  title,
  variant = 'primary',
  loading,
  icon,
  disabled,
  style,
  ...props
}: Omit<PressableProps, 'children'> & {
  title: string;
  variant?: Variant;
  loading?: boolean;
  icon?: ReactNode;
}) {
  const v = variants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      {...props}
      style={(state) => [
        styles.base,
        v.container,
        (disabled || loading) && styles.disabled,
        state.pressed && styles.pressed,
        typeof style === 'function' ? style(state) : style,
      ]}>
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text variant="label" style={[styles.label, v.text]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { fontSize: 16 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});

const variants = {
  primary: StyleSheet.create({ container: { backgroundColor: colors.accent }, text: { color: colors.accentText } }),
  secondary: StyleSheet.create({
    container: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
    text: { color: colors.text },
  }),
  ghost: StyleSheet.create({ container: { backgroundColor: 'transparent' }, text: { color: colors.textMuted } }),
  light: StyleSheet.create({ container: { backgroundColor: '#FFFFFF' }, text: { color: colors.paperText } }),
  dark: StyleSheet.create({ container: { backgroundColor: '#000000' }, text: { color: '#FFFFFF' } }),
};
