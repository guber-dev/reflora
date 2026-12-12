import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

import { track } from './analytics';
import { config } from './config';
import { supabase } from './supabase';
import { isTelegram, miniAppLink, shareInTelegram } from './telegram';

type Target = 'listing' | 'favorites' | 'profile';

/** Creates (or reuses) the user's share code for a target and opens the share sheet. Returns 'copied' on web without Web Share. */
export async function shareLink(target: Target, id: string | null, text: string): Promise<'shared' | 'copied'> {
  const { data, error } = await supabase.rpc('create_share_link', { p_target_type: target, p_target_id: id });
  if (error) throw error;
  const url = `${config.siteUrl}/s/${data as string}`;
  track('share_created', { target });
  // Inside Telegram: pick a chat; the link opens the mini app right at what was shared.
  if (isTelegram() && (await shareInTelegram(miniAppLink(`s_${data as string}`) ?? url, text))) return 'shared';
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: object) => Promise<void> }) : null;
    if (nav?.share) {
      await nav.share({ title: 'Flava', text, url }).catch(() => undefined);
      return 'shared';
    }
    await Clipboard.setStringAsync(url);
    return 'copied';
  }
  await Share.share({ message: `${text} ${url}`, url });
  return 'shared';
}

/** Opens the share sheet with the user's personal invite link (the link itself is never shown in the UI). */
export async function shareInvite(code: string): Promise<'shared' | 'copied'> {
  const url = `${config.siteUrl}/i/${code}`;
  const text = 'Заходи во Flava: листай букеты как сторис и дари цветы.';
  track('share_created', { target: 'invite' });
  if (isTelegram() && (await shareInTelegram(miniAppLink(`i_${code}`) ?? url, text))) return 'shared';
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: object) => Promise<void> }) : null;
    if (nav?.share) {
      await nav.share({ title: 'Flava', text, url }).catch(() => undefined);
      return 'shared';
    }
    await Clipboard.setStringAsync(`${text} ${url}`);
    return 'copied';
  }
  await Share.share({ message: `${text} ${url}`, url });
  return 'shared';
}
