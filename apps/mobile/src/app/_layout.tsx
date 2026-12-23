import '@/global.css';

import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangSync } from '@/components/lang-sync';
import { PushBridge } from '@/components/push-bridge';
import { TelegramBridge } from '@/components/telegram-bridge';
import { ToastHost } from '@/components/toast-host';
import { track } from '@/lib/analytics';
import { AuthProvider, useAuth } from '@/lib/auth';
import { HeartProvider } from '@/lib/heart';
import { welcomeSeen } from '@/lib/onboarding';
import { SellerModeProvider } from '@/lib/seller-mode';
import { isTelegram } from '@/lib/telegram';
import { AppThemeProvider, useColors, useTheme } from '@/theme/theme';
import { fontFiles } from '@/theme/tokens';
import { I18nProvider } from '@/lib/i18n';

SplashScreen.preventAutoHideAsync();

// Navigation colours (screen backgrounds, headers) follow the chosen app theme.
function NavigationTheme({ children }: { children: ReactNode }) {
  const { scheme, colors } = useTheme();
  const value = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.border },
    };
  }, [scheme, colors]);
  return (
    <ThemeProvider value={value}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </ThemeProvider>
  );
}

function RootStack() {
  const colors = useColors();
  const { loading } = useAuth();
  const segments = useSegments();
  const [welcomeDone, setWelcomeDone] = useState<boolean | null>(null);

  useEffect(() => {
    welcomeSeen().then(setWelcomeDone);
  }, []);

  // Launch metric for the admin («Пользователи» → «Запуски»): once auth is known, and again after 30+ minutes away.
  useEffect(() => {
    if (loading) return;
    let away = 0;
    track('app_open', { tg: isTelegram() });
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away = Date.now();
      else if (s === 'active' && away && Date.now() - away > 30 * 60000) {
        away = 0;
        track('app_open', { tg: isTelegram(), resumed: true });
      }
    });
    return () => sub.remove();
  }, [loading]);

  // First launch: benefit slides only. Preferences are filled in the profile.
  // Shared links, sign-in, legal pages and the admin are never interrupted.
  const top = segments[0] as string | undefined;
  const welcomeRedirected = useRef(false);
  const welcomeVisited = useRef(false);
  // The feed must never flash before the slides: keep the splash/cover until we are on them.
  const redirecting =
    loading ||
    welcomeDone === null ||
    (!welcomeDone && (!top || top === '(tabs)') && !welcomeVisited.current);
  useEffect(() => {
    if (!redirecting) SplashScreen.hideAsync();
  }, [redirecting]);
  useEffect(() => {
    if (loading || welcomeDone === null) return;
    if (!welcomeDone) {
      if (top === 'welcome') welcomeVisited.current = true;
      else if (welcomeVisited.current) setWelcomeDone(true); // the visitor left the slides
      else if (!welcomeRedirected.current && (!top || top === '(tabs)')) {
        welcomeRedirected.current = true;
        router.replace('/welcome');
      }
    }
    // No questionnaire after the slides: people fill in preferences in the profile themselves.
  }, [loading, welcomeDone, top]);

  return (
    <>
    <TelegramBridge />
    <PushBridge />
    <LangSync />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth/index" options={{ presentation: 'modal' }} />
      <Stack.Screen name="feed-filters" options={{ presentation: 'modal' }} />
      <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
      <Stack.Screen name="s/[code]" />
      <Stack.Screen name="listing/[id]" />
      <Stack.Screen name="checkout/[id]" />
      <Stack.Screen name="checkout/chat/[id]" />
      <Stack.Screen name="order/[id]" />
      <Stack.Screen name="partner" />
      <Stack.Screen name="plans/index" />
      <Stack.Screen name="plans/[id]" />
      <Stack.Screen name="seller/[id]" />
      <Stack.Screen name="shop/edit" />
      <Stack.Screen name="shop/verify" />
      <Stack.Screen name="shop/payment" />
      <Stack.Screen name="sale/[id]" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="legal/privacy" />
      <Stack.Screen name="legal/delete-account" />
      <Stack.Screen name="link" />
      <Stack.Screen name="profile-edit" />
      <Stack.Screen name="account" />
      <Stack.Screen name="wishlists" />
      <Stack.Screen name="wishlist-edit" />
      <Stack.Screen name="recipients" />
      <Stack.Screen name="language" />
    </Stack>
    <ToastHost />
    {redirecting ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} /> : null}
    </>
  );
}

export default function RootLayout() {
  // Onest and Caveat (theme/tokens). Not awaited: text shows in the system font for a moment if they are late.
  useFonts(fontFiles);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AppThemeProvider>
        <I18nProvider>
        <NavigationTheme>
          <AuthProvider>
            <HeartProvider>
              <SellerModeProvider>
                <RootStack />
              </SellerModeProvider>
            </HeartProvider>
          </AuthProvider>
        </NavigationTheme>
        </I18nProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
