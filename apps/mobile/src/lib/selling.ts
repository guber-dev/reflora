import { supabase } from './supabase';

export type MySeller = { id: string; name: string; type: 'shop' | 'private'; verified_at: string | null };
export type MyListing = { id: string; title: string; price_minor: number; status: string; rejection_reason: string | null; created_at: string };

export const listingStatusLabel: Record<string, string> = {
  draft: 'Черновик',
  pending_review: 'На проверке',
  active: 'Опубликован',
  sold: 'Продан',
  hidden: 'Скрыт',
  rejected: 'Отклонён',
};

export async function mySeller(): Promise<MySeller | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data, error } = await supabase.from('sellers').select('id, name, type, verified_at').eq('user_id', u.user.id).maybeSingle();
  if (!error) return (data as MySeller) ?? null;
  // Database without the shop-verification migration yet: no verified_at column.
  const { data: old } = await supabase.from('sellers').select('id, name, type').eq('user_id', u.user.id).maybeSingle();
  return old ? ({ ...(old as Omit<MySeller, 'verified_at'>), verified_at: null }) : null;
}

export async function becomeSeller(input: {
  name: string;
  type: 'shop' | 'private';
  whatsapp: string | null;
  telegram?: string | null;
  address?: string | null;
  mapUrl?: string | null;
  instagram?: string | null;
}) {
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('sellers')
    .insert({
      user_id: u.user!.id,
      name: input.name,
      type: input.type,
      contact_whatsapp: input.whatsapp,
      contact_telegram: input.telegram ?? null,
      ...(input.address ? { address: input.address } : null),
      ...(input.mapUrl ? { map_url: input.mapUrl } : null),
      ...(input.instagram ? { instagram: input.instagram } : null),
    })
    .select('id, name, type')
    .single();
  if (error) throw error;
  return { ...(data as Omit<MySeller, 'verified_at'>), verified_at: null };
}

export async function myListings(sellerId: string): Promise<MyListing[]> {
  const { data } = await supabase
    .from('listings')
    .select('id, title, price_minor, status, rejection_reason, created_at')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });
  return (data ?? []) as MyListing[];
}

function extFor(mime: string | undefined, video: boolean) {
  if (video) return mime?.includes('quicktime') ? 'mov' : mime?.includes('webm') ? 'webm' : 'mp4';
  return mime?.includes('png') ? 'png' : mime?.includes('webp') ? 'webp' : 'jpg';
}

async function uploadMedia(uri: string, mime: string | undefined, video: boolean): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const path = `${u.user!.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extFor(mime, video)}`;
  const body = await (await fetch(uri)).arrayBuffer();
  const bucket = video ? 'listing-videos' : 'listing-photos';
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, body, { contentType: mime ?? (video ? 'video/mp4' : 'image/jpeg') });
  if (error) throw error;
  return path;
}

/** Max video file size: the storage bucket limit (Supabase free plan maximum). */
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export type NewListing = {
  sellerId: string;
  title: string;
  composition: string;
  description: string;
  priceMinor: number;
  oldPriceMinor: number | null;
  quantity: number;
  condition: 'new' | 'excellent' | 'good';
  pickup: boolean;
  delivery: boolean;
  deliveryPriceMinor: number;
  anonymous: boolean;
  tagIds: string[];
  photos: { uri: string; mime?: string }[];
  video: { uri: string; mime?: string; durationSeconds: number | null } | null;
};

/**
 * Uploads photos and the video, then creates the listing for moderation.
 * The database enforces the plan: listing quota, photo count and video access.
 */
export async function submitListing(l: NewListing): Promise<string> {
  const paths: string[] = [];
  for (const p of l.photos) paths.push(await uploadMedia(p.uri, p.mime, false));
  const videoPath = l.video ? await uploadMedia(l.video.uri, l.video.mime, true) : null;
  const { data, error } = await supabase
    .from('listings')
    .insert({
      seller_id: l.sellerId,
      title: l.title,
      composition: l.composition || null,
      description: l.description || null,
      price_minor: l.priceMinor,
      old_price_minor: l.oldPriceMinor,
      quantity: l.quantity,
      condition: l.condition,
      received_at: new Date().toISOString().slice(0, 10),
      pickup_available: l.pickup,
      delivery_available: l.delivery,
      delivery_price_minor: l.delivery ? l.deliveryPriceMinor : 0,
      is_anonymous: l.anonymous,
      status: 'pending_review',
    })
    .select('id')
    .single();
  if (error) throw error;
  const id = data.id as string;
  if (paths.length) {
    const { error: e1 } = await supabase.from('listing_photos').insert(paths.map((storage_path, position) => ({ listing_id: id, storage_path, position })));
    if (e1) throw e1;
  }
  if (videoPath) {
    const { error: ev } = await supabase.from('listing_photos').insert({
      listing_id: id,
      storage_path: videoPath,
      position: 100,
      kind: 'video',
      duration_seconds: l.video?.durationSeconds ?? null,
    });
    if (ev) throw ev;
  }
  if (l.tagIds.length) {
    const { error: e2 } = await supabase.from('listing_tags').insert(l.tagIds.map((taxonomy_id) => ({ listing_id: id, taxonomy_id })));
    if (e2) throw e2;
  }
  return id;
}

// ---------------------------------------------------------------------------
// Seller statistics and sales
// ---------------------------------------------------------------------------
export type ListingStats = {
  id: string;
  title: string;
  status: string;
  rejection_reason: string | null;
  price_minor: number;
  created_at: string;
  photo: string | null;
  /** Shown in the swipe feed. */
  impressions: number;
  /** Bouquet page opened. */
  views: number;
  viewers: number;
  favorites: number;
  orders: number;
  revenue_minor: number;
};

export type SellerStats = {
  period_days: number;
  totals: {
    impressions: number;
    views: number;
    viewers: number;
    favorites: number;
    orders: number;
    revenue_minor: number;
    active_listings: number;
  };
  daily: { day: string; views: number; impressions: number }[];
  listings: ListingStats[];
};

export async function mySellerStats(days = 30): Promise<SellerStats | null> {
  const { data, error } = await supabase.rpc('my_seller_stats', { p_days: days });
  if (error) throw error;
  return (data as SellerStats | null) ?? null;
}

export type Sale = {
  id: string;
  number: number;
  status: string;
  delivery_type: string;
  total_minor: number;
  currency: string;
  created_at: string;
  listing_id: string;
  listing_title: string;
};

export async function mySales(): Promise<Sale[]> {
  const { data, error } = await supabase.rpc('my_sales', { p_limit: 100 });
  if (error) throw error;
  return (data ?? []) as Sale[];
}

// ---------------------------------------------------------------------------
// Edit / delete a listing that is waiting for moderation (or was rejected)
// ---------------------------------------------------------------------------
/** Statuses where the seller may still change or delete the bouquet. */
export const editableStatuses = ['draft', 'pending_review', 'rejected'];

/** «Нет в наличии»: скрыть опубликованный букет от покупателей или вернуть в продажу (RLS отдаёт покупателям только active/sold). */
export async function setListingHidden(id: string, hidden: boolean) {
  const { error } = await supabase
    .from('listings')
    .update({ status: hidden ? 'hidden' : 'active' })
    .eq('id', id)
    .in('status', hidden ? ['active'] : ['hidden']);
  if (error) throw error;
}

export type EditableListing = {
  id: string;
  title: string;
  composition: string;
  description: string;
  price_minor: number;
  old_price_minor: number | null;
  quantity: number;
  condition: 'new' | 'excellent' | 'good';
  pickup: boolean;
  delivery: boolean;
  delivery_price_minor: number;
  anonymous: boolean;
  tagIds: string[];
  /** Storage paths of already uploaded photos, in order. */
  photos: string[];
  video: { path: string; durationSeconds: number | null } | null;
};

export async function fetchEditableListing(id: string): Promise<EditableListing | null> {
  const [{ data: l }, { data: ph }, { data: tg }] = await Promise.all([
    supabase
      .from('listings')
      .select('id, title, composition, description, price_minor, old_price_minor, quantity, condition, pickup_available, delivery_available, delivery_price_minor, is_anonymous')
      .eq('id', id)
      .maybeSingle(),
    supabase.from('listing_photos').select('storage_path, kind, duration_seconds, position').eq('listing_id', id).order('position'),
    supabase.from('listing_tags').select('taxonomy_id').eq('listing_id', id),
  ]);
  if (!l) return null;
  const media = (ph ?? []) as { storage_path: string; kind: string | null; duration_seconds: number | null }[];
  const video = media.find((m) => m.kind === 'video');
  return {
    id: l.id,
    title: l.title,
    composition: l.composition ?? '',
    description: l.description ?? '',
    price_minor: l.price_minor,
    old_price_minor: l.old_price_minor,
    quantity: l.quantity ?? 1,
    condition: (l.condition ?? 'new') as EditableListing['condition'],
    pickup: !!l.pickup_available,
    delivery: !!l.delivery_available,
    delivery_price_minor: l.delivery_price_minor ?? 0,
    anonymous: !!l.is_anonymous,
    tagIds: ((tg ?? []) as { taxonomy_id: string }[]).map((t) => t.taxonomy_id),
    photos: media.filter((m) => m.kind !== 'video').map((m) => m.storage_path),
    video: video ? { path: video.storage_path, durationSeconds: video.duration_seconds } : null,
  };
}

export type ListingEdit = Omit<NewListing, 'sellerId' | 'photos' | 'video'> & {
  id: string;
  /** Existing photos keep their storage path; new ones carry a local uri. */
  photos: { uri: string; mime?: string; path?: string }[];
  video: { uri: string; mime?: string; durationSeconds: number | null; path?: string } | null;
};

/** Saves changes; a rejected bouquet goes back to moderation (the database guard does this). */
export async function updateListing(l: ListingEdit): Promise<void> {
  const paths: string[] = [];
  for (const p of l.photos) paths.push(p.path ?? (await uploadMedia(p.uri, p.mime, false)));
  const videoPath = l.video ? (l.video.path ?? (await uploadMedia(l.video.uri, l.video.mime, true))) : null;
  const { error } = await supabase
    .from('listings')
    .update({
      title: l.title,
      composition: l.composition || null,
      description: l.description || null,
      price_minor: l.priceMinor,
      old_price_minor: l.oldPriceMinor,
      quantity: l.quantity,
      condition: l.condition,
      pickup_available: l.pickup,
      delivery_available: l.delivery,
      delivery_price_minor: l.delivery ? l.deliveryPriceMinor : 0,
      is_anonymous: l.anonymous,
    })
    .eq('id', l.id);
  if (error) throw error;
  const { error: d1 } = await supabase.from('listing_photos').delete().eq('listing_id', l.id);
  if (d1) throw d1;
  if (paths.length) {
    const { error: e1 } = await supabase.from('listing_photos').insert(paths.map((storage_path, position) => ({ listing_id: l.id, storage_path, position })));
    if (e1) throw e1;
  }
  if (videoPath) {
    const { error: ev } = await supabase.from('listing_photos').insert({
      listing_id: l.id,
      storage_path: videoPath,
      position: 100,
      kind: 'video',
      duration_seconds: l.video?.durationSeconds ?? null,
    });
    if (ev) throw ev;
  }
  const { error: d2 } = await supabase.from('listing_tags').delete().eq('listing_id', l.id);
  if (d2) throw d2;
  if (l.tagIds.length) {
    const { error: e2 } = await supabase.from('listing_tags').insert(l.tagIds.map((taxonomy_id) => ({ listing_id: l.id, taxonomy_id })));
    if (e2) throw e2;
  }
}

/** Deletes an own bouquet that is not published yet. Needs the "delete own unpublished listing" policy. */
export async function deleteListing(id: string): Promise<void> {
  const { data, error } = await supabase.from('listings').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('not_deleted');
}
