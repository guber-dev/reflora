import { publicUrl, supabase } from './supabase';
import { t, translatedField } from './i18n';

export type Tag = { id: string; kind: 'flower' | 'color' | 'style' | 'format' | 'extra'; slug: string; name: string };

export type ListingCard = {
  id: string;
  title: string;
  description: string | null;
  composition: string | null;
  price_minor: number;
  old_price_minor: number | null;
  currency: string;
  condition: 'new' | 'excellent' | 'good' | null;
  received_at: string | null;
  pickup_available: boolean;
  delivery_available: boolean;
  delivery_price_minor: number;
  status: string;
  available_qty: number;
  seller_id: string;
  seller_name: string;
  seller_type: 'shop' | 'private';
  seller_is_demo: boolean;
  /** The shop passed the admin check (never true on anonymous listings). */
  seller_verified?: boolean;
  is_anonymous?: boolean;
  district_name: string | null;
  photos: string[];
  /** Storage path of the product video (bucket listing-videos), if the seller added one. */
  video?: string | null;
  tags: Tag[];
  published_at: string | null;
  /** 0 = affordable, shown first; 1 and 2 are dearer. The server decides (setting feed.cheap_first_som). */
  price_tier?: number;
  is_favorite?: boolean;
  is_mine?: boolean;
  /** People who saw the bouquet in the feed or opened it, and people who keep it in favourites (listing_stats). */
  views?: number;
  likes?: number;
};

export type FeedSource = 'general' | 'personal' | 'recipient';
export type SwipeDirection = 'left' | 'up' | 'right';
export type SortKey = 'new' | 'cheap' | 'expensive';

export function photoUrl(path: string) {
  return /^https?:\/\//.test(path) ? path : publicUrl('listing-photos', path);
}

export function videoUrl(path: string) {
  return /^https?:\/\//.test(path) ? path : publicUrl('listing-videos', path);
}

export async function fetchFeed(exclude: string[] = [], limit = 20): Promise<ListingCard[]> {
  const { data, error } = await supabase.rpc('get_feed', { p_limit: limit, p_exclude: exclude });
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

export async function fetchListing(id: string): Promise<ListingCard | null> {
  const { data, error } = await supabase.rpc('get_listing', { p_id: id });
  if (error) throw error;
  return (data as ListingCard | null) ?? null;
}

/** min/max are prices in minor units (null = no bound). The server caps limit at 100. */
export async function searchListings(opts: {
  tags?: string[];
  sort?: SortKey;
  offset?: number;
  min?: number | null;
  max?: number | null;
  limit?: number;
}): Promise<ListingCard[]> {
  const { data, error } = await supabase.rpc('search_listings', {
    p_tags: opts.tags?.length ? opts.tags : null,
    p_min: opts.min ?? null,
    p_max: opts.max ?? null,
    p_sort: opts.sort ?? 'new',
    p_limit: opts.limit ?? 40,
    p_offset: opts.offset ?? 0,
  });
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

/** Every matching bouquet (up to 300), page by page: the server caps one page at 100. */
export async function searchAllListings(opts: Omit<Parameters<typeof searchListings>[0], 'limit' | 'offset'>): Promise<ListingCard[]> {
  const all: ListingCard[] = [];
  for (let offset = 0; offset < 300; offset += 100) {
    const page = await searchListings({ ...opts, limit: 100, offset });
    all.push(...page);
    if (page.length < 100) break;
  }
  return all;
}

export async function recordSwipe(listing: string, direction: SwipeDirection, source: FeedSource = 'general') {
  const { error } = await supabase.rpc('record_swipe', { p_listing: listing, p_direction: direction, p_source: source });
  if (error) throw error;
}

export async function toggleFavorite(listing: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('toggle_favorite', { p_listing: listing });
  if (error) throw error;
  return !!data;
}

export async function fetchFavorites(): Promise<ListingCard[]> {
  const { data, error } = await supabase.rpc('my_favorites');
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

export async function fetchTaxonomy(): Promise<Tag[]> {
  const { data, error } = await supabase.from('taxonomy').select('id, kind, slug, name:name_ru').order('kind').order('sort');
  if (error) throw error;
  // Names are stored in Russian; the translation (lib/i18n) is read on every access, so a language switch applies at once.
  return ((data ?? []) as Tag[]).map((tag) => translatedField(tag, 'name'));
}

/** Placeholder tint for bouquets without photos, from their colour tag. */
const tint: Record<string, [string, string]> = {
  white: ['#E9E4DC', '#BFB6A8'],
  pink: ['#F4B6C8', '#C9708C'],
  red: ['#E8505B', '#8E1F2B'],
  peach: ['#FFC9A3', '#D98A5B'],
  yellow: ['#F7DB6A', '#C99A1E'],
  purple: ['#C8B0F0', '#7E5CB8'],
  blue: ['#A9C8F5', '#5079B8'],
  mixed: ['#F7C873', '#D9547A'],
};
export function placeholderColors(card: Pick<ListingCard, 'tags'>): [string, string] {
  const c = card.tags.find((t) => t.kind === 'color');
  return (c && tint[c.slug]) || ['#3A3A40', '#1F1F23'];
}

/** Adds the «seen» and «liked» counters to cards; cards stay as they are if the counters are unavailable. */
export async function withStats(cards: ListingCard[]): Promise<ListingCard[]> {
  if (!cards.length) return cards;
  const { data, error } = await supabase.rpc('listing_stats', { p_ids: cards.map((c) => c.id).slice(0, 100) });
  if (error || !Array.isArray(data)) return cards;
  const by = new Map((data as { id: string; views: number; likes: number }[]).map((r) => [r.id, r]));
  return cards.map((c) => {
    const s = by.get(c.id);
    return s ? { ...c, views: s.views, likes: s.likes } : c;
  });
}

/** 1 234 → «1,2 тыс» for the counters on photos. */
export function compactCount(n: number) {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k < 10 ? k.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(k)} ${t('тыс')}`;
}
