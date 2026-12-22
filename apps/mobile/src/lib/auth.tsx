import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { track } from './analytics';
import { savePendingWishlist } from './gifts';
import { attributePendingCode, rememberCode } from './pending-code';
import { dropPush } from './push';
import { rememberSession, supabase } from './supabase';
import { isTelegram, telegramInitData, telegramStartParam } from './telegram';
import { t } from './i18n';

WebBrowser.maybeCompleteAuthSession();

export type Profile = {
  id: string;
  display_name: string | null;
  avatar_path: string | null;
  gender: 'female' | 'male' | 'other' | null;
  birth_date: string | null;
  start_intent: 'give' | 'receive' | 'sell' | null;
  city_id: string;
  referral_code: string;
  onboarding_status: 'pending' | 'completed' | 'skipped';
  accept_gifts: boolean;
  /** Wishlist link shows the phone / birthday (migration 20261215090000; undefined before it). */
  share_phone?: boolean;
  share_birthday?: boolean;
  status: 'active' | 'blocked';
  created_at: string;
};


type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  /** Inside the Telegram Mini App: signs in with the Telegram account (verified on the server). */
  signInWithTelegram: () => Promise<void>;
  /** Website sign-in with the Telegram Login Widget payload (shop cabinet outside Telegram). */
  signInWithTelegramWidget: (user: Record<string, string | number>) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

const redirectTo = makeRedirectUri({ scheme: 'reflora', path: 'auth/callback' });

/**
 * Where web sign-in returns. The site root is now a static landing page (not the app),
 * so we come back to the page that asked for sign-in: `/auth?next=/admin` returns to /admin.
 */
function webRedirectTo() {
  const url = new URL(window.location.href);
  const next = url.searchParams.get('next');
  const path = next && next.startsWith('/') && !next.startsWith('//') ? next : url.pathname.startsWith('/auth') ? '/admin' : url.pathname;
  return window.location.origin + path;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    setProfile((data as Profile | null) ?? null);
  }, []);

  const signInWithTelegram = useCallback(async () => {
    const initData = telegramInitData();
    if (!initData) throw new Error('Not in Telegram');
    // Opened from a friend's link: keep the code so the referral is attributed on this first sign-in.
    const code = telegramStartParam()?.match(/^[si]_([A-Za-z0-9-]+)$/)?.[1];
    if (code) await rememberCode(code);
    const { data, error } = await supabase.functions.invoke<{ access_token: string; refresh_token: string }>('telegram-auth', {
      body: { initData },
    });
    if (error || !data?.access_token) throw error ?? new Error('Telegram sign-in failed');
    const { data: set, error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    if (sessionError) throw sessionError;
    rememberSession(set.session);
  }, []);

  const signInWithTelegramWidget = useCallback(async (user: Record<string, string | number>) => {
    const { data, error } = await supabase.functions.invoke<{ access_token: string; refresh_token: string }>('telegram-auth', {
      body: { widget: user },
    });
    if (error || !data?.access_token) throw error ?? new Error('Telegram sign-in failed');
    const { data: set, error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    if (sessionError) throw sessionError;
    rememberSession(set.session);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      let current = data.session;
      // In Telegram the user is already known: sign in silently instead of showing a sign-in screen.
      if (!current && isTelegram()) {
        await signInWithTelegram().catch(() => undefined);
        current = (await supabase.auth.getSession()).data.session;
      }
      setSession(current);
      await loadProfile(current?.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      rememberSession(next);
      setSession(next);
      // defer DB calls out of the auth callback
      setTimeout(async () => {
        await loadProfile(next?.user.id);
        if (event === 'SIGNED_IN') {
          const attributed = await attributePendingCode();
          if (attributed) track('referral_attributed');
          await savePendingWishlist();
        }
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile, signInWithTelegram]);

  const signInWithGoogle = useCallback(async () => {
    if (Platform.OS === 'web') {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: webRedirectTo(), queryParams: { prompt: 'select_account' } },
      });
      if (error) throw error;
      return;
    }
    // select_account: Google always shows the account list, so «Сменить аккаунт» can pick another one.
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'success') {
      const code = new URL(result.url).searchParams.get('code');
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) throw exchangeError;
      }
    }
  }, []);

  const signInWithApple = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: { redirectTo: Platform.OS === 'web' ? webRedirectTo() : redirectTo },
      });
      if (error) throw error;
      return;
    }
    // Native Sign in with Apple on iOS (required by App Store rules when Google sign-in is offered).
    const rawNonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) throw new Error(t('Apple не вернул токен'));
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error) throw error;
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
    if (name) {
      const { data } = await supabase.auth.getUser();
      if (data.user) await supabase.from('profiles').update({ display_name: name }).eq('id', data.user.id);
    }
  }, []);

  const signOut = useCallback(async () => {
    await dropPush();
    rememberSession(null);
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      session,
      profile,
      loading,
      refreshProfile: () => loadProfile(session?.user.id),
      signInWithGoogle,
      signInWithApple,
      signInWithTelegram,
      signInWithTelegramWidget,
      signOut,
    }),
    [session, profile, loading, loadProfile, signInWithGoogle, signInWithApple, signInWithTelegram, signInWithTelegramWidget, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
