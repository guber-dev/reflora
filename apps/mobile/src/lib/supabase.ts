import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { config } from './config';

// The last known access token, kept in memory. In the Telegram Mini App the stored session was seen to vanish a few
// seconds after sign-in (requests then went out as `anon` and every write failed). Whenever a data request would be
// sent with only the publishable key, this token is used instead, so a signed-in user stays signed in.
let liveToken: { token: string; exp: number } | null = null;

export function rememberSession(session: Session | null) {
  liveToken = session ? { token: session.access_token, exp: session.expires_at ?? 0 } : null;
}

const dataUrl = /\/(rest|storage|functions)\/v1\//;

const fetchWithLiveToken: typeof fetch = (input, init) => {
  if (!liveToken || liveToken.exp * 1000 < Date.now() + 30_000) return fetch(input, init);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!dataUrl.test(url)) return fetch(input, init);
  const headers = new Headers(init?.headers);
  if (headers.get('Authorization') !== `Bearer ${config.supabaseKey}`) return fetch(input, init);
  headers.set('Authorization', `Bearer ${liveToken.token}`);
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(config.supabaseUrl, config.supabaseKey, {
  global: { fetch: fetchWithLiveToken },
  auth: {
    // On web supabase-js uses localStorage by default; on native we persist in AsyncStorage.
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
    flowType: 'pkce',
  },
});

// Refresh tokens only while the app is in the foreground (native).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export function publicUrl(bucket: 'listing-photos' | 'listing-videos' | 'avatars' | 'payment-qr', path: string) {
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
