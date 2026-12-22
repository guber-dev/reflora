// Machine translation of shop texts into the interface language (edge function translate-listing, Claude Haiku).
import type { Lang } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export type ListingTranslation = { description: string; composition: string };

const memo = new Map<string, ListingTranslation>();

export async function translateListing(listingId: string, lang: Lang): Promise<ListingTranslation> {
  const key = `${listingId}:${lang}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const { data, error } = await supabase.functions.invoke<ListingTranslation>('translate-listing', {
    body: { listing_id: listingId, lang },
  });
  if (error || !data) throw error ?? new Error('translate failed');
  memo.set(key, data);
  return data;
}
