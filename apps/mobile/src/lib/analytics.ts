// Minimal product analytics: events go to the `events` table.
// Never put addresses, phone numbers or recipient names into props.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import { isTelegram } from './telegram';

export type EventName =
  | 'signup_completed'
  | 'app_opened'
  | 'sign_in'
  | 'welcome_opened'
  | 'welcome_finished'
  | 'onboarding_completed'
  | 'onboarding_skipped'
  | 'listing_impression'
  | 'listing_opened'
  | 'swipe'
  | 'swipe_undone'
  | 'feed_replay'
  | 'favorite_added'
  | 'share_created'
  | 'share_opened'
  | 'referral_attributed'
  | 'connection_accepted'
  | 'checkout_started'
  | 'plan_payment_claimed'
  | 'order_created'
  | 'payment_claimed'
  | 'payment_confirmed'
  | 'order_completed'
  | 'order_cancelled'
  | 'instagram_opened'
  | 'site_opened'
  | 'seller_contact'
  | 'order_chat_fallback'
  | 'map_opened'
  | 'seller_mode_switched'
  | 'become_seller_started';

const ANON_KEY = 'reflora.anonId';
let anonId: string | null = null;

async function getAnonId() {
  if (anonId) return anonId;
  try {
    anonId = await AsyncStorage.getItem(ANON_KEY);
    if (!anonId) {
      anonId = Math.random().toString(36).slice(2) + Date.now().toString(36);
      await AsyncStorage.setItem(ANON_KEY, anonId);
    }
  } catch {
    anonId = 'unknown';
  }
  return anonId;
}

export async function track(name: EventName, props: Record<string, string | number | boolean | null> = {}) {
  try {
    const { data } = await supabase.auth.getSession();
    await supabase.from('events').insert({
      name,
      props,
      user_id: data.session?.user.id ?? null,
      anon_id: await getAnonId(),
      platform: Platform.OS,
    });
  } catch {
    // analytics must never break the app
  }
}

/** Where the app runs: the iOS app, the Telegram mini app or a browser. */
export function appSource(): 'ios' | 'android' | 'telegram' | 'web' {
  if (Platform.OS !== 'web') return Platform.OS === 'ios' ? 'ios' : 'android';
  return isTelegram() ? 'telegram' : 'web';
}

let opened = false;
/** One «app_opened» per cold start (launch metric for the admin dashboard). */
export function trackAppOpened() {
  if (opened) return;
  opened = true;
  track('app_opened', { source: appSource() });
}

const SIGNED_KEY = 'reflora.signedInAs';
/** «sign_in» once per account and device (Supabase repeats SIGNED_IN on refresh), with the provider used. */
export async function trackSignIn(userId: string, provider: string | null) {
  try {
    if ((await AsyncStorage.getItem(SIGNED_KEY)) === userId) return;
    await AsyncStorage.setItem(SIGNED_KEY, userId);
  } catch {
    // ignore
  }
  track('sign_in', { source: appSource(), provider });
}
