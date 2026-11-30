// Remembers the share/referral code a visitor arrived with, so it can be
// attributed after they sign up (possibly much later, on the same device).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabase';

const KEY = 'reflora.pendingCode';

export async function rememberCode(code: string) {
  try {
    const existing = await AsyncStorage.getItem(KEY);
    if (!existing) await AsyncStorage.setItem(KEY, code); // first touch wins
  } catch {
    // storage can be unavailable (private browsing); attribution is best-effort
  }
}

export async function getPendingCode() {
  try {
    return await AsyncStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Call once a session exists. The server decides whether the user is eligible. */
export async function attributePendingCode() {
  const code = await getPendingCode();
  if (!code) return false;
  const { data, error } = await supabase.rpc('attribute_referral', { p_code: code });
  if (!error) {
    try {
      await AsyncStorage.removeItem(KEY);
    } catch {}
  }
  return data === true;
}
