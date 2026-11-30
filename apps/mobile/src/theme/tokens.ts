// Reflora design tokens. Dark base with a lime accent, following the Bloom mockups.
import { Platform } from 'react-native';

export const colors = {
  bg: '#0E0E0F',
  surface: '#1A1A1C',
  surfaceRaised: '#242427',
  border: '#2E2E32',
  text: '#FFFFFF',
  textMuted: '#A3A3AB',
  textFaint: '#6E6E76',
  accent: '#DCF94A',        // lime
  accentText: '#111111',    // text on lime
  paper: '#F6F2EE',         // light sheet (bouquet card details)
  paperText: '#151515',
  paperMuted: '#6B6560',
  danger: '#FF6B6B',
  success: '#5BD68A',
  warning: '#FFB547',
  info: '#8EA8FF',
  overlay: 'rgba(0,0,0,0.55)',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

export const font = {
  family: Platform.select({ web: 'var(--font-display)', default: undefined }),
  size: { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, display: 34 },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' },
} as const;

export const layout = {
  maxContentWidth: 520, // the web version keeps a phone-like column on wide screens
} as const;
