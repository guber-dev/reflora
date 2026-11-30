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

export async function reportListing(listingId: string, reason: string) {
  const { error } = await supabase.rpc('report_listing', { p_listing: listingId, p_reason: reason });
  if (error) throw error;
}
