// Flava design tokens. Light and dark palettes; components read the active one via useColors / makeStyles.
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
  /** Pink tinted surface: selected chips, notices, «Адрес скрыт». */
  accentSoft: string;
  /** Deep red for pressed states and emphasis. */
  accentDeep: string;
  /** Brand signal red: the heart mark, the city name, likes. */
  brand: string;
  paper: string;
  paperText: string;
  paperMuted: string;
  danger: string;
  success: string;
  warning: string;
  info: string;
  overlay: string;
};

// Flava 2.0 palette from the design kit (prototype 1.1.0): warm neutrals, the photo sets the colour,
// red only where the eye must link two things (mark, action, reaction).
const dark: Palette = {
  bg: '#171417',
  surface: '#292428',
  surfaceRaised: '#302A30',
  border: '#392F35',
  text: '#F5F2F3',
  textMuted: '#C4BABE',
  textFaint: '#8E8388',
  accent: '#ED2947',        // main action fill
  accentText: '#FFFFFF',
  accentSoft: '#47252F',
  accentDeep: '#D92542',
  brand: '#FF657B',
  paper: '#FFFFFF',         // light sheet (payment box, QR); screens move off it as they are redone
  paperText: '#191719',
  paperMuted: '#807A7C',
  danger: '#FF8799',
  success: '#3DD68C',
  warning: '#FFB547',
  info: '#8EA8FF',
  overlay: 'rgba(0,0,0,0.55)',
};

const light: Palette = {
  bg: '#FFFFFF',
  surface: '#F8F6F6',
  surfaceRaised: '#F1EDEE',
  border: '#EFEBEC',
  text: '#191719',
  textMuted: '#807A7C',
  textFaint: '#ABA4A6',
  accent: '#E72138',        // main action fill, white text stays readable
  accentText: '#FFFFFF',
  accentSoft: '#FFEDF0',
  accentDeep: '#D91B30',
  brand: '#F32C41',
  paper: '#F8F6F6',
  paperText: '#191719',
  paperMuted: '#807A7C',
  danger: '#D91B30',
  success: '#17955A',
  warning: '#C77A00',
  info: '#3E63DD',
  overlay: 'rgba(0,0,0,0.4)',
};

export const palettes = { dark, light } as const;
export type ColorScheme = keyof typeof palettes;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

// Onest (interface) and Caveat (short handwritten lines), loaded in the root layout.
// Static files: each weight is its own family, so the family is picked from fontWeight (see fontFamilyFor).
export const fontFiles = {
  Onest_400Regular: require('@expo-google-fonts/onest/400Regular/Onest_400Regular.ttf'),
  Onest_500Medium: require('@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf'),
  Onest_600SemiBold: require('@expo-google-fonts/onest/600SemiBold/Onest_600SemiBold.ttf'),
  Onest_700Bold: require('@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf'),
  Onest_800ExtraBold: require('@expo-google-fonts/onest/800ExtraBold/Onest_800ExtraBold.ttf'),
  Onest_900Black: require('@expo-google-fonts/onest/900Black/Onest_900Black.ttf'),
  Caveat_600SemiBold: require('@expo-google-fonts/caveat/600SemiBold/Caveat_600SemiBold.ttf'),
} as const;

const ONEST: Record<number, keyof typeof fontFiles> = {
  400: 'Onest_400Regular',
  500: 'Onest_500Medium',
  600: 'Onest_600SemiBold',
  700: 'Onest_700Bold',
  800: 'Onest_800ExtraBold',
  900: 'Onest_900Black',
};

/** Onest family for a CSS-like weight ('bold' = 700); the kit's 450/650/710 round to the nearest file. */
export function fontFamilyFor(weight?: string | number): string {
  const n = weight === 'bold' ? 700 : weight === undefined || weight === 'normal' ? 400 : Number(weight) || 400;
  const step = Math.min(900, Math.max(400, Math.round(n / 100) * 100));
  return ONEST[step];
}

export const handwriting = 'Caveat_600SemiBold';

export const font = {
  family: 'Onest_400Regular',
  size: { xs: 12, sm: 14, md: 15, lg: 19, xl: 22, xxl: 28, display: 34 },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' },
} as const;

export const layout = {
  maxContentWidth: 520, // the web version keeps a phone-like column on wide screens
} as const;
