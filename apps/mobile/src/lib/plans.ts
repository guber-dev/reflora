import { Platform } from 'react-native';

import { supabase } from './supabase';

// App Store rules: paid seller plans are not sold inside the iOS app (no in-app purchase).
// On iOS sellers see their current plan but no plan purchase screens or calls to action.
// Plans are hidden through 2027-03-08: uploads are free and unlimited for now (limits are lifted in the DB too).
export const plansEnabled = false;
export const plansPurchasable = plansEnabled && Platform.OS !== 'ios';

export type SellerPlan = {
  id: string;
  name: string;
  description: string | null;
  price_minor: number;
  currency: string;
  duration_days: number;
  listings_limit: number;
  listings_period_days: number;
  max_photos: number;
  video_allowed: boolean;
  max_video_seconds: number;
  sort: number;
  is_active: boolean;
};

export type MyPlanStatus = {
  plan: SellerPlan;
  used: number;
  remaining: number;
  next_slot_at: string | null;
  active_until: string | null;
  pending: { id: string; plan_id: string; status: 'created' | 'awaiting_confirmation'; number: number } | null;
};

export type PlanPayment = {
  id: string;
  number: number;
  plan_id: string;
  plan_name: string;
  amount_minor: number;
  currency: string;
  duration_days: number;
  status: 'created' | 'awaiting_confirmation' | 'active' | 'rejected' | 'cancelled';
  qr_image_path: string | null;
  bank: string | null;
  holder_name: string | null;
  reference: string;
  starts_at: string | null;
  ends_at: string | null;
  admin_note: string | null;
};

export async function fetchPlans(): Promise<SellerPlan[]> {
  const { data, error } = await supabase.from('seller_plans').select('*').order('sort');
  if (error) throw error;
  return (data ?? []) as SellerPlan[];
}

export async function myPlanStatus(): Promise<MyPlanStatus> {
  const { data, error } = await supabase.rpc('my_seller_plan');
  if (error) throw error;
  return data as MyPlanStatus;
}

export async function requestPlan(planId: string): Promise<string> {
  const { data, error } = await supabase.rpc('request_seller_plan', { p_plan: planId });
  if (error) throw error;
  return data as string;
}

export async function getPlanPayment(id: string): Promise<PlanPayment | null> {
  const { data, error } = await supabase.rpc('get_plan_payment', { p_sub: id });
  if (error) throw error;
  return ((data as PlanPayment[] | null) ?? [])[0] ?? null;
}

export async function claimPlanPayment(id: string) {
  const { error } = await supabase.rpc('claim_plan_payment', { p_sub: id });
  if (error) throw error;
}

export async function cancelPlanRequest(id: string) {
  const { error } = await supabase.rpc('cancel_plan_request', { p_sub: id });
  if (error) throw error;
}

/** "1 букет в неделю", "15 букетов за 30 дней" */
export function listingsQuotaText(p: Pick<SellerPlan, 'listings_limit' | 'listings_period_days'>) {
  const n = p.listings_limit;
  const word = plural(n, 'букет', 'букета', 'букетов');
  if (p.listings_period_days === 7) return `${n} ${word} в неделю`;
  if (p.listings_period_days === 30) return `${n} ${word} в месяц`;
  return `${n} ${word} за ${p.listings_period_days} ${plural(p.listings_period_days, 'день', 'дня', 'дней')}`;
}

export function planFeatures(p: SellerPlan): string[] {
  return [
    listingsQuotaText(p),
    `до ${p.max_photos} фото в объявлении`,
    p.video_allowed ? `видео букета до ${p.max_video_seconds} сек` : 'без видео',
  ];
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/** Human text for limit errors raised by the database triggers. */
export function planErrorText(e: unknown): string | null {
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (msg.includes('plan_limit_listings')) return plansPurchasable ? 'Лимит букетов на вашем тарифе исчерпан. Подключите тариф побольше или дождитесь нового периода.' : 'Лимит букетов на вашем тарифе исчерпан. Новые места появятся в следующем периоде.';
  if (msg.includes('plan_limit_photos')) return 'На вашем тарифе нельзя добавить столько фото.';
  if (msg.includes('plan_no_video')) return plansPurchasable ? 'Видео доступно только на тарифе Про.' : 'Видео недоступно на вашем тарифе.';
  if (msg.includes('plan_video_too_long')) return 'Видео слишком длинное для вашего тарифа.';
  return null;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export type AdminPlanPayment = {
  id: string;
  number: number;
  status: PlanPayment['status'];
  plan_id: string;
  plan_name: string;
  amount_minor: number;
  seller_name: string;
  account_label: string | null;
  created_at: string;
  claimed_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
};

export async function adminPlanPayments(filter: 'check' | 'active' | 'all'): Promise<AdminPlanPayment[]> {
  const { data, error } = await supabase.rpc('admin_plan_payments', { p_filter: filter });
  if (error) throw error;
  return (data ?? []) as AdminPlanPayment[];
}

export async function confirmPlanPayment(id: string) {
  const { error } = await supabase.rpc('confirm_plan_payment', { p_sub: id, p_note: null });
  if (error) throw error;
}

export async function rejectPlanPayment(id: string, note: string) {
  const { error } = await supabase.rpc('reject_plan_payment', { p_sub: id, p_note: note });
  if (error) throw error;
}

export async function updatePlan(id: string, patch: Partial<Omit<SellerPlan, 'id'>>) {
  const { error } = await supabase.from('seller_plans').update(patch).eq('id', id);
  if (error) throw error;
}

export type AdminSeller = {
  id: string;
  name: string;
  type: 'shop' | 'private';
  verified_at: string | null;
  created_at: string;
  listings_active: number;
  plan_id: string | null;
  plan_name: string | null;
  plan_ends_at: string | null;
};

export async function adminSellers(query: string): Promise<AdminSeller[]> {
  const { data, error } = await supabase.rpc('admin_sellers', { p_query: query.trim() || null });
  if (error) throw error;
  return (data ?? []) as AdminSeller[];
}

/** Gives a seller a plan for free for `days` days; returns the new end date. */
export async function grantPlan(sellerId: string, planId: string, days: number, note?: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_grant_plan', {
    p_seller: sellerId,
    p_plan: planId,
    p_days: days,
    p_note: note ?? null,
  });
  if (error) throw error;
  return data as string;
}
