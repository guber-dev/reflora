import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { t } from './i18n';

/** Deletes the signed-in account (personal data and sign-in), keeping only anonymised order records. */
export async function deleteMyAccount() {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
}

export const reportReasons = [
  'Неприемлемые фото или текст',
  'Похоже на мошенничество',
  'Букет не соответствует описанию',
  'Другое',
] as const;

/** True if the signed-in user already reported this listing (reports are readable by their author). */
export async function hasReportedListing(listingId: string): Promise<boolean> {
  const { data } = await supabase.from('reports').select('id').eq('target_type', 'listing').eq('target_id', listingId).limit(1);
  return !!data?.length;
}

export async function reportListing(listingId: string, reason: string) {
  const { error } = await supabase.rpc('report_listing', { p_listing: listingId, p_reason: reason });
  if (error) throw error;
}

/** What to show under the name: Telegram accounts have a technical address, not a real one. */
export function accountLabel(user: User) {
  if (user.phone) return `+${user.phone}`;
  if (user.email?.endsWith('@telegram.flava.world')) {
    const handle = user.user_metadata?.telegram_username;
    return handle ? `Telegram @${handle}` : t('Вход через Telegram');
  }
  return user.email;
}
