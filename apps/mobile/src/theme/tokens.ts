// Flava design tokens. Light and dark palettes; components read the active one via useColors / makeStyles.
import { Platform } from 'react-native';

export type Palette = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentText: string;
  paper: string;
  paperText: string;
  paperMuted: string;
  danger: string;
  success: string;
  warning: string;
  info: string;
  overlay: string;
};

// Brand: dark, white and a raspberry red-pink accent.
const dark: Palette = {
  bg: '#0B0B0D',
  surface: '#17171A',
  surfaceRaised: '#222226',
  border: '#2D2D32',
  text: '#FFFFFF',
  textMuted: '#A1A1AA',
  textFaint: '#6B6B74',
  accent: '#FF2E63',        // red-pink
  accentText: '#FFFFFF',    // text on the accent
  paper: '#FFFFFF',         // light sheet (bouquet card details, payment box)
  paperText: '#0B0B0D',
  paperMuted: '#6B6B74',
  danger: '#FF6B5B',
  success: '#3DD68C',
  warning: '#FFB547',
  info: '#8EA8FF',
  overlay: 'rgba(0,0,0,0.55)',
};

const light: Palette = {
  bg: '#FFFFFF',
  surface: '#F4F4F6',
  surfaceRaised: '#EBEBEF',
  border: '#E1E1E6',
  text: '#0B0B0D',
  textMuted: '#5F5F68',
  textFaint: '#9696A0',
  accent: '#E8194F',        // a touch deeper, so white text on it stays readable
  accentText: '#FFFFFF',
  paper: '#F4F4F6',
  paperText: '#0B0B0D',
  paperMuted: '#5F5F68',
  danger: '#D93A2B',
  success: '#17955A',
  warning: '#C77A00',
  info: '#3E63DD',
  overlay: 'rgba(0,0,0,0.4)',
};

export const palettes = { dark, light } as const;
export type ColorScheme = keyof typeof palettes;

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
