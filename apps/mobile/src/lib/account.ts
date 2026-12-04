import { supabase } from './supabase';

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
