import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { config } from './config';

export const supabase = createClient(config.supabaseUrl, config.supabaseKey, {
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
