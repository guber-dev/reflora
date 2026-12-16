import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, View } from 'react-native';

import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

import { Text } from './text';

/** For text-only back links at the top of a screen: aligns the text with the title below. */
export const backButtonStyle = { paddingHorizontal: 0, minHeight: 40 } as const;

type Variant = 'primary' | 'secondary' | 'ghost' | 'light' | 'dark';

export function Button({
  title,
  variant = 'primary',
  loading,
  icon,
  iconAfter,
  disabled,
  style,
  ...props
}: Omit<PressableProps, 'children'> & {
  title: string;
  variant?: Variant;
  loading?: boolean;
  icon?: ReactNode;
  /** Put the icon after the title (arrows «Дальше →»). */
  iconAfter?: boolean;
}) {
  const variants = useVariants();
  const v = { container: variants[`${variant}Container`], text: variants[`${variant}Text`] };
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
        <View style={[styles.row, iconAfter && styles.rowReverse]}>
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
    minHeight: 54,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowReverse: { flexDirection: 'row-reverse' },
  label: { fontSize: 16, letterSpacing: -0.3 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.97 }] },
});

const useVariants = makeStyles((colors) => ({
  primaryContainer: { backgroundColor: colors.accent },
  primaryText: { color: colors.accentText },
  secondaryContainer: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  secondaryText: { color: colors.text },
  ghostContainer: { backgroundColor: 'transparent' },
  ghostText: { color: colors.textMuted },
  // Over photos and on the light payment sheet; the same in both themes.
  lightContainer: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border },
  lightText: { color: '#191719' },
  darkContainer: { backgroundColor: '#000000' },
  darkText: { color: '#FFFFFF' },
}));
