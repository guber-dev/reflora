import '@/global.css';

import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TelegramBridge } from '@/components/telegram-bridge';
import { ToastHost } from '@/components/toast-host';
import { AuthProvider, useAuth } from '@/lib/auth';
import { HeartProvider } from '@/lib/heart';
import { welcomeSeen } from '@/lib/onboarding';
import { SellerModeProvider } from '@/lib/seller-mode';
import { AppThemeProvider, useColors, useTheme } from '@/theme/theme';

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
  const { loading, session, profile } = useAuth();
  const segments = useSegments();
  const [welcomeDone, setWelcomeDone] = useState<boolean | null>(null);

  useEffect(() => {
    welcomeSeen().then(setWelcomeDone);
  }, []);

  // First launch: benefit slides. After sign-in: the profile questionnaire, once.
  // Shared links, sign-in, legal pages and the admin are never interrupted.
  const top = segments[0] as string | undefined;
  const welcomeRedirected = useRef(false);
  const welcomeVisited = useRef(false);
  const busyRoutes = ['onboarding', 'welcome', 'auth', 'legal', 'admin', 's', 'i', 'link', 'partner', 'shop', 'plans', 'sale', 'seller-help'];
  // The feed must never flash before the slides or the questionnaire: keep the splash/cover until we are on them.
  const redirecting =
    loading ||
    welcomeDone === null ||
    (!welcomeDone && (!top || top === '(tabs)') && !welcomeVisited.current) ||
    (welcomeDone && !!session && profile?.onboarding_status === 'pending' && !busyRoutes.includes(top ?? ''));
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
      return; // the questionnaire waits until the slides are done
    }
    if (session && profile?.onboarding_status === 'pending' && !busyRoutes.includes(top ?? '')) {
      router.push('/onboarding');
    }
  }, [loading, welcomeDone, session, profile?.onboarding_status, top]);

  return (
    <>
    <TelegramBridge />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth/index" options={{ presentation: 'modal' }} />
      <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
      <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
      <Stack.Screen name="s/[code]" />
      <Stack.Screen name="listing/[id]" />
      <Stack.Screen name="checkout/[id]" />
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
      <Stack.Screen name="link" />
    </Stack>
    <ToastHost />
    {redirecting ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AppThemeProvider>
        <NavigationTheme>
          <AuthProvider>
            <HeartProvider>
              <SellerModeProvider>
                <RootStack />
              </SellerModeProvider>
            </HeartProvider>
          </AuthProvider>
        </NavigationTheme>
      </AppThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
