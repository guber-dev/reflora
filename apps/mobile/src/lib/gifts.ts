// Gifts to other people: saved recipients, several wishlists, status of gifts sent to me.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { ListingCard } from './listings';
import { t } from './i18n';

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
  if (m.includes('own wishlist')) return t('Это ваш собственный вишлист: выберите «Себе».');
  if (m.includes('no address')) return t('Владелец вишлиста ещё не указал адрес доставки. Напишите ему или введите адрес сами.');
  if (m.includes('name required')) return t('Укажите имя получателя.');
  if (m.includes('address required')) return t('Укажите адрес получателя: улица, дом, квартира.');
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
  switch (g.status) {
    case 'in_delivery':
      return g.surprise ? t('Вам едет сюрприз!') : t('Вам уже едет букет!');
    case 'completed':
      return t('Доставлен');
    default:
      return g.surprise ? t('Для вас готовят сюрприз') : t('Для вас готовят букет');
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

// ---- wishlists other people sent me (migration 20261216090000) ---------------------------------

export type SavedWishlist = { contact_id: string; created: boolean; new_list: boolean; date_added: boolean };

/** Opening someone's link keeps their wishlist in «Вишлист → Близких» (and their birthday in my dates). Own list: null. */
export async function saveReceivedWishlist(code: string): Promise<SavedWishlist | null> {
  const { data, error } = await supabase.rpc('save_received_wishlist', { p_code: code });
  if (error) throw error;
  return (data ?? null) as SavedWishlist | null;
}

/** «Отменить» after an automatic save: removes only what that save added. */
export async function undoReceivedWishlist(s: SavedWishlist, code: string) {
  if (s.created) {
    await supabase.from('special_dates').delete().eq('contact_id', s.contact_id);
    await deleteGiftContact(s.contact_id);
  } else if (s.new_list) {
    await supabase.from('gift_contact_wishlists').delete().eq('contact_id', s.contact_id).eq('code', code.toLowerCase());
  }
}

export type ReceivedList = {
  contact_id: string;
  contact_name: string;
  owner_name: string | null;
  avatar_path: string | null;
  code: string;
  list_name: string;
  items: number;
  unavailable: number;
  photos: string[];
  added_at: string;
  birth_month: number | null;
  birth_day: number | null;
};

/** A person in «Близких»: my name for them, their own name and photo, their lists (newest first). */
export type ReceivedPerson = {
  contact_id: string;
  name: string;
  owner_name: string | null;
  avatar_path: string | null;
  lists: ReceivedList[];
  items: number;
  birth_month: number | null;
  birth_day: number | null;
  /** Days until the birthday, when the person shares it. */
  days_to_birthday: number | null;
};

export function daysToBirthday(month: number | null, day: number | null, now = new Date()): number | null {
  if (!month || !day) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
  return Math.round((next.getTime() - today.getTime()) / 86400000);
}

export async function myReceivedWishlists(): Promise<ReceivedPerson[]> {
  const { data, error } = await supabase.rpc('my_received_wishlists');
  if (error) throw error;
  const people = new Map<string, ReceivedPerson>();
  for (const l of (data ?? []) as ReceivedList[]) {
    const p = people.get(l.contact_id);
    if (p) {
      p.lists.push(l);
      p.items += l.items;
      continue;
    }
    people.set(l.contact_id, {
      contact_id: l.contact_id,
      name: l.contact_name,
      owner_name: l.owner_name,
      avatar_path: l.avatar_path,
      lists: [l],
      items: l.items,
      birth_month: l.birth_month,
      birth_day: l.birth_day,
      days_to_birthday: daysToBirthday(l.birth_month, l.birth_day),
    });
  }
  // nearest birthday first, then the most recent link
  return [...people.values()].sort(
    (a, b) => (a.days_to_birthday ?? 999) - (b.days_to_birthday ?? 999) || b.lists[0].added_at.localeCompare(a.lists[0].added_at),
  );
}

/** «Убрать» from «Близких» in the wishlist tab: the contact stays in my contacts, its lists go. */
export async function forgetReceivedWishlists(contactId: string) {
  const { error } = await supabase.from('gift_contact_wishlists').delete().eq('contact_id', contactId);
  if (error) throw error;
}

/** A link opened before signing in is saved right after the sign-in. */
const PENDING_KEY = 'reflora.pendingWishlist';
export const rememberPendingWishlist = (code: string) => AsyncStorage.setItem(PENDING_KEY, code).catch(() => undefined);
export async function savePendingWishlist() {
  const code = await AsyncStorage.getItem(PENDING_KEY).catch(() => null);
  if (!code) return;
  await AsyncStorage.removeItem(PENDING_KEY).catch(() => undefined);
  await saveReceivedWishlist(code).catch(() => undefined);
}
