// Active colour theme: the user picks light, dark or "as on the device" in the profile.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, useColorScheme } from 'react-native';

import { useTelegramColorScheme } from '@/lib/telegram';

import { type ColorScheme, type Palette, palettes } from './tokens';

export type ThemePreference = 'system' | ColorScheme;

const STORAGE_KEY = 'reflora.theme';

type ThemeValue = {
  scheme: ColorScheme;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeValue>({
  scheme: 'dark',
  colors: palettes.dark,
  preference: 'system',
  setPreference: () => undefined,
});

function isPreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

// On web the saved choice is read synchronously, so the page never flashes the wrong theme.
function readWebPreference(): ThemePreference | null {
  if (Platform.OS !== 'web') return null;
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isPreference(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  // In the Telegram Mini App "as on the device" means as in Telegram.
  const telegram = useTelegramColorScheme();
  const device = useColorScheme();
  const system = telegram ?? device;
  const [preference, setPref] = useState<ThemePreference | null>(readWebPreference);

  useEffect(() => {
    if (preference !== null) return;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => setPref(isPreference(v) ? v : 'system'))
      .catch(() => setPref('system'));
  }, [preference]);

  const pref = preference ?? 'system';
  const scheme: ColorScheme = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;
  const colors = palettes[scheme];

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.background = colors.bg;
    root.style.colorScheme = scheme;
    document.body.style.background = colors.bg;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg);
  }, [colors, scheme]);

  const value = useMemo<ThemeValue>(
    () => ({
      scheme,
      colors,
      preference: pref,
      setPreference: (p) => {
        setPref(p);
        AsyncStorage.setItem(STORAGE_KEY, p).catch(() => undefined);
      },
    }),
    [scheme, colors, pref],
  );

  // Native reads the saved choice asynchronously; the splash screen stays up meanwhile.
  if (preference === null) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}

type StyleInput = Parameters<typeof StyleSheet.create>[0];

/** Styles that depend on the palette. Each palette's sheet is built once and reused. */
export function makeStyles<S extends StyleInput>(factory: (colors: Palette) => S & StyleInput): () => Readonly<S> {
  const cache = new Map<Palette, Readonly<S>>();
  return function useStyles() {
    const colors = useColors();
    let sheet = cache.get(colors);
    if (!sheet) {
      sheet = StyleSheet.create(factory(colors));
      cache.set(colors, sheet);
    }
    return sheet;
  };
}
