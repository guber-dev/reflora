import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

import { track } from './analytics';
import { config } from './config';
import { supabase } from './supabase';

type Target = 'listing' | 'favorites' | 'profile';

/** Creates (or reuses) the user's share code for a target and opens the share sheet. Returns 'copied' on web without Web Share. */
export async function shareLink(target: Target, id: string | null, text: string): Promise<'shared' | 'copied'> {
  const { data, error } = await supabase.rpc('create_share_link', { p_target_type: target, p_target_id: id });
  if (error) throw error;
  const url = `${config.siteUrl}/s/${data as string}`;
  track('share_created', { target });
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: object) => Promise<void> }) : null;
    if (nav?.share) {
      await nav.share({ title: 'Reflora', text, url }).catch(() => undefined);
      return 'shared';
    }
    await Clipboard.setStringAsync(url);
    return 'copied';
  }
  await Share.share({ message: `${text} ${url}`, url });
  return 'shared';
}
