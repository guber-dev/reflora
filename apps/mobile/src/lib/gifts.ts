// Gifts to other people: saved recipients, several wishlists, status of gifts sent to me.
import { supabase } from './supabase';
import type { ListingCard } from './listings';

// ---- who the gift is for -------------------------------------------------------------------

export type GiftContact = {
  id: string;
  name: string;
  phone: string | null;
  address_line: string | null;
  comment: string | null;
  /** Saved from this person's wishlist link: a gift goes to their hidden wishlist address, their own photo is shown. */
  wishlist_code?: string | null;
};

export async function myGiftContacts(): Promise<GiftContact[]> {
  const { data } = await supabase
    .from('gift_contacts')
    .select('*') // wishlist_code exists after migration 20261215120000
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  return (data ?? []) as GiftContact[];
}

export async function saveGiftContact(c: {
  id?: string;
  name: string;
  phone?: string | null;
  address_line?: string | null;
  comment?: string | null;
  wishlist_code?: string | null;
}) {
  const row: Record<string, string | null> = {
    name: c.name.trim(),
    phone: c.phone?.trim() || null,
    address_line: c.address_line?.trim() || null,
    comment: c.comment?.trim() || null,
  };
  if (c.wishlist_code !== undefined) row.wishlist_code = c.wishlist_code;
  if (c.id) {
    const { error } = await supabase.from('gift_contacts').update(row).eq('id', c.id);
    if (error) throw error;
    return c.id;
  }
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('gift_contacts').insert({ ...row, owner_id: u.user!.id }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

/** Photos of contacts saved from a wishlist (the photo the person set in their own profile): contact id → avatar path. */
export async function contactAvatars(): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc('my_contact_avatars');
  if (error || !Array.isArray(data)) return {};
  return Object.fromEntries((data as { contact_id: string; avatar_path: string }[]).map((r) => [r.contact_id, r.avatar_path]));
}

export async function deleteGiftContact(id: string) {
  const { error } = await supabase.from('gift_contacts').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** Remembers which shared wishlist the buyer came from, so checkout can offer "gift to this person" without showing their address. */
let giftContext: { code: string; ownerName: string } | null = null;
export const setGiftContext = (c: { code: string; ownerName: string } | null) => {
  giftContext = c;
};
export const getGiftContext = () => giftContext;

export async function setOrderGift(input: {
  order: string;
  name: string;
  phone: string;
  address: string;
  wishlistCode: string | null;
  surprise: boolean;
  anonymous: boolean;
}) {
  const { error } = await supabase.rpc('set_order_gift', {
    p_order: input.order,
    p_name: input.name,
    p_phone: input.phone,
    p_address: input.address,
    p_wishlist_code: input.wishlistCode,
    p_surprise: input.surprise,
    p_anonymous: input.anonymous,
  });
  if (error) throw error;
}

export function giftErrorText(e: unknown) {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '');
  if (m.includes('own wishlist')) return 'Это ваш собственный вишлист: выберите «Себе».';
  if (m.includes('no address')) return 'Владелец вишлиста ещё не указал адрес доставки. Напишите ему или введите адрес сами.';
  if (m.includes('name required')) return 'Укажите имя получателя.';
  if (m.includes('address required')) return 'Укажите адрес получателя: улица, дом, квартира.';
  return null;
}

// ---- several wishlists ----------------------------------------------------------------------

export type Wishlist = {
  id: string;
  name: string;
  is_default: boolean;
  address_id: string | null;
  hide_address: boolean;
  share_code: string | null;
};

export async function myWishlists(): Promise<Wishlist[]> {
  await supabase.rpc('ensure_default_wishlist');
  const { data } = await supabase
    .from('wishlists')
    .select('id, name, is_default, address_id, hide_address, share_code')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });
  return (data ?? []) as Wishlist[];
}

export async function createWishlist(name: string): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('wishlists').insert({ user_id: u.user!.id, name: name.trim() }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

export async function updateWishlist(id: string, patch: Partial<Pick<Wishlist, 'name' | 'address_id' | 'hide_address'>>) {
  const { error } = await supabase.from('wishlists').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteWishlist(id: string) {
  const { error } = await supabase.from('wishlists').delete().eq('id', id).eq('is_default', false);
  if (error) throw error;
}

export async function wishlistListingIds(w: Wishlist, favoriteIds: string[]): Promise<string[]> {
  if (w.is_default) return favoriteIds;
  const { data } = await supabase.from('wishlist_items').select('listing_id').eq('wishlist_id', w.id).order('created_at', { ascending: false });
  return (data ?? []).map((r) => r.listing_id as string);
}

export async function addToWishlist(wishlistId: string, listingId: string) {
  const { error } = await supabase.from('wishlist_items').upsert({ wishlist_id: wishlistId, listing_id: listingId });
  if (error) throw error;
}

export async function removeFromWishlist(wishlistId: string, listingId: string) {
  const { error } = await supabase.from('wishlist_items').delete().eq('wishlist_id', wishlistId).eq('listing_id', listingId);
  if (error) throw error;
}

export type SharedWishlist = { owner_name: string | null; list_name: string; can_deliver: boolean; address_text: string | null; card: ListingCard };

export async function sharedWishlist(code: string): Promise<SharedWishlist[]> {
  const { data, error } = await supabase.rpc('shared_wishlist_v2', { p_code: code });
  if (error) throw error;
  return (data ?? []) as SharedWishlist[];
}

/** Link to an extra wishlist (the default one is shared through the usual favourites link). */
export function wishlistUrl(siteUrl: string, code: string) {
  return `${siteUrl}/wishlist/${code}`;
}

// ---- gifts for me -----------------------------------------------------------------------------

export type MyGift = {
  id: string;
  number: number;
  status: 'paid' | 'accepted' | 'in_delivery' | 'completed';
  surprise: boolean;
  sender_name: string | null;
  title: string | null;
  photo_path: string | null;
  card_note: string | null;
  delivery_at: string | null;
  created_at: string;
};

export async function myGifts(): Promise<MyGift[]> {
  const { data } = await supabase.rpc('my_gifts');
  return (data ?? []) as MyGift[];
}

export function giftStatusText(g: MyGift) {
  const what = g.surprise ? 'сюрприз' : 'букет';
  switch (g.status) {
    case 'in_delivery':
      return g.surprise ? 'Вам едет сюрприз!' : 'Вам уже едет букет!';
    case 'completed':
      return 'Доставлен';
    default:
      return `Для вас готовят ${what}`;
  }
}

export async function fetchCardsByIds(ids: string[]): Promise<ListingCard[]> {
  if (!ids.length) return [];
  const { data } = await supabase.rpc('listing_cards', { p_ids: ids });
  const cards = (data ?? []) as ListingCard[];
  return ids.map((id) => cards.find((c) => c.id === id)).filter(Boolean) as ListingCard[];
}

/** What the wishlist owner chose to show (migration 20261215100000): phone and birthday without the year. */
export type WishlistOwnerContact = { owner_name: string | null; phone: string | null; birth_month: number | null; birth_day: number | null };

export async function wishlistOwnerContact(code: string): Promise<WishlistOwnerContact | null> {
  const { data, error } = await supabase.rpc('wishlist_owner_contact', { p_code: code });
  if (error) return null; // not signed in, nothing shared, or the migration is not applied yet
  return ((data ?? []) as WishlistOwnerContact[])[0] ?? null;
}
