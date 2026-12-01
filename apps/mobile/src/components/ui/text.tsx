import { Platform, Text as RNText, type TextProps, StyleSheet } from 'react-native';

import { colors, font } from '@/theme/tokens';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
type Tone = 'default' | 'muted' | 'faint' | 'accent' | 'danger' | 'dark' | 'darkMuted';

export function Text({
  variant = 'body',
  tone = 'default',
  style,
  ...props
}: TextProps & { variant?: Variant; tone?: Tone }) {
  return <RNText {...props} style={[styles.base, styles[variant], toneStyles[tone], style]} />;
}

const styles = StyleSheet.create({
  // On web a long word (e-mail, link) must wrap instead of widening the page; native already does this.
  base: { fontFamily: font.family, color: colors.text, ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null) },
  display: { fontSize: font.size.display, fontWeight: font.weight.heavy, letterSpacing: -0.8, lineHeight: 40 },
  title: { fontSize: font.size.xxl, fontWeight: font.weight.bold, letterSpacing: -0.5, lineHeight: 34 },
  heading: { fontSize: font.size.lg, fontWeight: font.weight.semibold, lineHeight: 24 },
  body: { fontSize: font.size.md, fontWeight: font.weight.regular, lineHeight: 22 },
  label: { fontSize: font.size.sm, fontWeight: font.weight.semibold, lineHeight: 18 },
  caption: { fontSize: font.size.xs, fontWeight: font.weight.medium, lineHeight: 16 },
});

const toneStyles = StyleSheet.create({
  default: { color: colors.text },
  muted: { color: colors.textMuted },
  faint: { color: colors.textFaint },
  accent: { color: colors.accent },
  danger: { color: colors.danger },
  dark: { color: colors.paperText },
  darkMuted: { color: colors.paperMuted },
});
