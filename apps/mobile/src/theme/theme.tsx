// Active colour theme: the user picks light, dark or "as on the device" in the profile.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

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
  const target: ColorScheme = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;

  // Soft theme change: a veil in the new background colour fades in, the palette swaps underneath, the veil fades out.
  const [applied, setApplied] = useState<ColorScheme | null>(null);
  const veil = useSharedValue(0);
  useEffect(() => {
    if (preference === null) return;
    if (applied === null) {
      setApplied(target);
      return;
    }
    if (applied === target) {
      veil.value = withTiming(0, { duration: 200 });
      return;
    }
    const settle = () => {
      setApplied(target);
      veil.value = withTiming(0, { duration: 320 });
    };
    veil.value = withTiming(1, { duration: 170 }, (done) => {
      if (done) scheduleOnRN(settle);
    });
  }, [target, preference, applied, veil]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));

  const scheme: ColorScheme = applied ?? target;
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
  return (
    <ThemeContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        <Animated.View pointerEvents="none" style={[styles.veil, { backgroundColor: palettes[target].bg }, veilStyle]} />
      </View>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  veil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, elevation: 1000 },
});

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
