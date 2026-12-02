import type { ListingCard } from './listings';
import { supabase } from './supabase';

/** Seller profile as the seller edits it. */
export type SellerProfile = {
  id: string;
  name: string;
  type: 'shop' | 'private';
  description: string | null;
  address: string | null;
  /** Link to the shop in 2GIS. */
  map_url: string | null;
  instagram: string | null;
  contact_whatsapp: string | null;
  contact_telegram: string | null;
  verified_at: string | null;
};

const profileCols = 'id, name, type, description, address, map_url, instagram, contact_whatsapp, contact_telegram, verified_at';

export async function mySellerProfile(): Promise<SellerProfile | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data } = await supabase.from('sellers').select(profileCols).eq('user_id', u.user.id).maybeSingle();
  return (data as SellerProfile) ?? null;
}

export async function updateSellerProfile(id: string, patch: Partial<Omit<SellerProfile, 'id' | 'verified_at'>>) {
  const { data, error } = await supabase.from('sellers').update(patch).eq('id', id).select(profileCols).single();
  if (error) throw error;
  return data as SellerProfile;
}

export type VerificationRequest = {
  id: string;
  shop_name: string;
  legal_name: string | null;
  registration_number: string | null;
  address: string;
  phone: string;
  instagram: string | null;
  comment: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type MyVerification = { verified_at: string | null; request: VerificationRequest | null };

export async function myShopVerification(): Promise<MyVerification | null> {
  const { data, error } = await supabase.rpc('my_shop_verification');
  if (error) throw error;
  return (data as MyVerification | null) ?? null;
}

export type VerificationInput = {
  shopName: string;
  legalName: string;
  registrationNumber: string;
  address: string;
  phone: string;
  instagram: string;
  comment: string;
};

export async function requestShopVerification(v: VerificationInput): Promise<string> {
  const { data, error } = await supabase.rpc('request_shop_verification', {
    p_shop_name: v.shopName,
    p_legal_name: v.legalName,
    p_registration_number: v.registrationNumber,
    p_address: v.address,
    p_phone: v.phone,
    p_instagram: v.instagram,
    p_comment: v.comment,
  });
  if (error) throw error;
  return data as string;
}

export type SellerPage = {
  id: string;
  name: string;
  type: 'shop' | 'private';
  is_demo: boolean;
  verified: boolean;
  verified_at: string | null;
  description: string | null;
  address: string | null;
  map_url?: string | null;
  instagram: string | null;
  created_at: string;
  is_mine: boolean;
  listings: ListingCard[];
};

export async function fetchSellerPage(id: string): Promise<SellerPage | null> {
  const { data, error } = await supabase.rpc('get_seller_page', { p_id: id });
  if (error) throw error;
  return (data as SellerPage | null) ?? null;
}

/** "@my.shop", "instagram.com/my.shop/" → "my.shop". */
export function instagramHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const h = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : null;
}

export function instagramUrl(raw: string | null | undefined): string | null {
  const h = instagramHandle(raw);
  return h ? `https://instagram.com/${h}` : null;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export type AdminVerification = VerificationRequest & {
  seller_id: string;
  seller_name: string;
  seller_type: string;
  seller_verified_at: string | null;
  listings_active: number;
};

export async function adminShopVerifications(filter: 'pending' | 'verified' | 'all'): Promise<AdminVerification[]> {
  const { data, error } = await supabase.rpc('admin_shop_verifications', { p_filter: filter });
  if (error) throw error;
  return (data ?? []) as AdminVerification[];
}

export async function approveShop(requestId: string) {
  const { error } = await supabase.rpc('approve_shop_verification', { p_request: requestId });
  if (error) throw error;
}

export async function rejectShop(requestId: string, reason: string) {
  const { error } = await supabase.rpc('reject_shop_verification', { p_request: requestId, p_reason: reason });
  if (error) throw error;
}

export async function revokeShop(sellerId: string) {
  const { error } = await supabase.rpc('revoke_shop_verification', { p_seller: sellerId });
  if (error) throw error;
}
