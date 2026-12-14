// Push notifications (Flava 2.0, stage 7): the device's Expo push token is stored in push_tokens; the server
// (pg_cron in Supabase, see migration 20261214200000_push.sql) sends date reminders through the Expo push service.
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from './supabase';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let saved: string | null = null;

/**
 * Registers this device for pushes. With ask=false only a device that already allowed notifications is registered
 * (no system prompt); ask=true shows the iOS prompt once, at a moment the person understands why (a reminder).
 */
export async function ensurePush(ask: boolean): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return false;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { data: u } = await supabase.auth.getUser();
    if (!u.user || saved === `${u.user.id}:${token}`) return true;
    const { error } = await supabase.rpc('save_push_token', { p_token: token, p_platform: Platform.OS });
    if (!error) saved = `${u.user.id}:${token}`;
    return true;
  } catch {
    return false;
  }
}

/** Forget this device on sign-out, so the next account on the phone does not get someone else's reminders. */
export async function dropPush() {
  if (Platform.OS === 'web' || !saved) return;
  const token = saved.split(':').slice(1).join(':');
  saved = null;
  await supabase.rpc('drop_push_token', { p_token: token }).then(() => undefined, () => undefined);
}

/** Path from a tapped notification's data ({ url: '/dates' }), only inside the app. */
export function pushUrl(r: Notifications.NotificationResponse | null | undefined): string | null {
  const url = r?.notification.request.content.data?.url;
  return typeof url === 'string' && url.startsWith('/') ? url : null;
}
