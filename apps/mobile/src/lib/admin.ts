import { supabase } from './supabase';

export type AdminRole = 'owner' | 'operator' | 'finance';

export async function myAdminRole(): Promise<AdminRole | null> {
  const { data } = await supabase.rpc('my_admin_role');
  return (data as AdminRole | null) ?? null;
}

export type Dashboard = {
  period_days: number;
  users_total: number;
  users_new: number;
  sellers_total: number;
  listings_active: number;
  listings_pending: number;
  payments_to_check: number;
  orders_new: number;
  orders_paid: number;
  orders_completed: number;
  gmv_minor: number;
  points_issued: number;
  funnel: Record<string, number>;
  swipes: Record<string, number>;
  daily: { day: string; orders: number; visitors: number }[];
};

export async function fetchDashboard(days: number): Promise<Dashboard> {
  const { data, error } = await supabase.rpc('admin_dashboard', { p_days: days });
  if (error) throw error;
  return data as Dashboard;
}

export type PendingListing = {
  id: string;
  title: string;
  composition: string | null;
  description: string | null;
  price_minor: number;
  created_at: string;
  seller: { name: string; type: string } | null;
  photos: { storage_path: string; position: number; kind?: 'photo' | 'video' }[];
};

export async function pendingListings(): Promise<PendingListing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select('id, title, composition, description, price_minor, created_at, seller:sellers(name, type), photos:listing_photos(storage_path, position, kind)')
    .eq('status', 'pending_review')
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as unknown as PendingListing[];
}

export async function moderate(id: string, approve: boolean, reason?: string) {
  const { error } = await supabase.rpc('moderate_listing', { p_listing: id, p_approve: approve, p_reason: reason ?? null });
  if (error) throw error;
}

export type AdminOrder = {
  id: string;
  number: number;
  status: string;
  delivery_type: string;
  total_minor: number;
  created_at: string;
  payment_mode: string;
  listing: { title: string } | null;
  seller: { name: string } | null;
  payments: { status: string; amount_minor: number; claimed_at: string | null; account: { label: string } | null }[];
};

export async function adminOrders(filter: 'check' | 'active' | 'all'): Promise<AdminOrder[]> {
  let q = supabase
    .from('orders')
    .select('id, number, status, delivery_type, total_minor, created_at, payment_mode, listing:listings(title), seller:sellers(name), payments(status, amount_minor, claimed_at, account:payment_accounts(label))')
    .order('created_at', { ascending: false })
    .limit(100);
  if (filter === 'check') q = q.eq('status', 'awaiting_confirmation');
  if (filter === 'active') q = q.in('status', ['created', 'awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup', 'disputed']);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as AdminOrder[];
}

export async function confirmPayment(order: string) {
  const { error } = await supabase.rpc('confirm_payment', { p_order: order, p_note: null });
  if (error) throw error;
}
export async function rejectPayment(order: string, note: string) {
  const { error } = await supabase.rpc('reject_payment', { p_order: order, p_note: note });
  if (error) throw error;
}
export async function advanceOrder(order: string, to: string) {
  const { error } = await supabase.rpc('advance_order', { p_order: order, p_to: to, p_reason: null });
  if (error) throw error;
}

export type PaymentAccount = {
  id: string;
  label: string;
  bank: string | null;
  holder_name: string | null;
  qr_image_path: string;
  is_active: boolean;
  weight: number;
  daily_limit_minor: number | null;
};

export async function paymentAccounts(): Promise<PaymentAccount[]> {
  const { data, error } = await supabase.from('payment_accounts').select('*').order('created_at');
  if (error) throw error;
  return (data ?? []) as PaymentAccount[];
}

export async function addPaymentAccount(input: { label: string; bank: string; holder: string; file: { uri: string; mime?: string } }) {
  const ext = input.file.mime?.includes('png') ? 'png' : 'jpg';
  const path = `qr/${Date.now()}.${ext}`;
  const body = await (await fetch(input.file.uri)).arrayBuffer();
  const up = await supabase.storage.from('payment-qr').upload(path, body, { contentType: input.file.mime ?? 'image/jpeg' });
  if (up.error) throw up.error;
  const { error } = await supabase.from('payment_accounts').insert({ label: input.label, bank: input.bank || null, holder_name: input.holder || null, qr_image_path: path });
  if (error) throw error;
}

export async function setAccountActive(id: string, active: boolean) {
  const { error } = await supabase.from('payment_accounts').update({ is_active: active }).eq('id', id);
  if (error) throw error;
}

export type Setting = { key: string; value: unknown; comment: string | null };

export async function currentSettings(): Promise<Setting[]> {
  const { data, error } = await supabase.from('current_settings').select('key, value, comment').order('key');
  if (error) throw error;
  return (data ?? []) as Setting[];
}

export async function saveSetting(key: string, value: unknown) {
  const { error } = await supabase.rpc('set_setting', { p_key: key, p_value: value, p_comment: null });
  if (error) throw error;
}

export type ListingReport = {
  id: string;
  reason: string;
  created_at: string;
  listing: { id: string; title: string; status: string; photos: { storage_path: string; position: number; kind?: 'photo' | 'video' }[] } | null;
};

export async function openListingReports(): Promise<ListingReport[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('id, reason, created_at, target_id')
    .eq('target_type', 'listing')
    .eq('status', 'open')
    .order('created_at');
  if (error) throw error;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.target_id as string))];
  const { data: listings } = ids.length
    ? await supabase.from('listings').select('id, title, status, photos:listing_photos(storage_path, position, kind)').in('id', ids)
    : { data: [] };
  const byId = new Map((listings ?? []).map((l) => [l.id as string, l]));
  return rows.map((r) => ({
    id: r.id as string,
    reason: r.reason as string,
    created_at: r.created_at as string,
    listing: (byId.get(r.target_id as string) as ListingReport['listing']) ?? null,
  }));
}

export async function resolveListingReport(id: string, hide: boolean) {
  const { error } = await supabase.rpc('resolve_listing_report', { p_report: id, p_hide: hide });
  if (error) throw error;
}
