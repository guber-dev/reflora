import { Platform, StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { font, fontFamilyFor } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
type Tone = 'default' | 'muted' | 'faint' | 'accent' | 'danger' | 'dark' | 'darkMuted';

export function Text({
  variant = 'body',
  tone = 'default',
  style,
  ...props
}: TextProps & { variant?: Variant; tone?: Tone }) {
  const styles = useStyles();
  const toneStyles = useToneStyles();
  const flat: TextStyle = StyleSheet.flatten([styles.base, styles[variant], toneStyles[tone], style] as TextProps['style']) ?? {};
  // Static Onest files: the weight lives in the family name, so pick it from fontWeight unless a family is set;
  // fontWeight is dropped so no platform fakes a bolder face on top.
  const family = flat.fontFamily && flat.fontFamily !== font.family ? flat.fontFamily : fontFamilyFor(flat.fontWeight);
  return <RNText {...props} style={[flat, { fontFamily: family, fontWeight: undefined }]} />;
}

const useStyles = makeStyles((colors) => ({
  // On web a long word (e-mail, link) must wrap instead of widening the page; native already does this.
  base: { fontFamily: font.family, color: colors.text, ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null) },
  // Kit scale: screen title 28/650, subtitle 19/650, base 15/450 (line 1.36), tracking slightly negative.
  display: { fontSize: font.size.display, fontWeight: '800', letterSpacing: -1.4, lineHeight: 38 },
  title: { fontSize: font.size.xxl, fontWeight: '600', letterSpacing: -1.3, lineHeight: 34 },
  heading: { fontSize: font.size.lg, fontWeight: '600', letterSpacing: -0.7, lineHeight: 23 },
  body: { fontSize: font.size.md, fontWeight: '400', letterSpacing: -0.2, lineHeight: 21 },
  label: { fontSize: font.size.sm, fontWeight: '600', letterSpacing: -0.2, lineHeight: 18 },
  caption: { fontSize: font.size.xs, fontWeight: '500', letterSpacing: -0.1, lineHeight: 16 },
}));

const useToneStyles = makeStyles((colors) => ({
  default: { color: colors.text },
  muted: { color: colors.textMuted },
  faint: { color: colors.textFaint },
  accent: { color: colors.accent },
  danger: { color: colors.danger },
  dark: { color: colors.paperText },
  darkMuted: { color: colors.paperMuted },
}));
