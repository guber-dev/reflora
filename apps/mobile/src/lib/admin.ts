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

/** A chat order whose recipient address is hidden from the buyer: the shop asks Flava for it by number. */
export type AddressRequest = {
  id: number;
  created_at: string;
  done_at: string | null;
  listing_title: string | null;
  shop_name: string | null;
  shop_whatsapp: string | null;
  shop_telegram: string | null;
  buyer_name: string | null;
  recipient_name: string | null;
};
export type RevealedAddress = { recipient_name: string | null; phone: string | null; address_line: string; address_comment: string | null };

export async function addressRequests(): Promise<AddressRequest[]> {
  const { data, error } = await supabase.rpc('admin_address_requests');
  if (error) throw error;
  return (data ?? []) as AddressRequest[];
}
/** null = no longer available (address removed, buyer blocked or the request is older than 30 days). Every call is written to the audit log. */
export async function revealAddress(id: number): Promise<RevealedAddress | null> {
  const { data, error } = await supabase.rpc('admin_reveal_address', { p_id: id });
  if (error) throw error;
  return ((data ?? []) as RevealedAddress[])[0] ?? null;
}
export async function closeAddressRequest(id: number, done: boolean) {
  const { error } = await supabase.rpc('admin_close_address_request', { p_id: id, p_done: done });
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

// ---- Merging a Telegram account into a Google/Apple account (owner only) ----

export type MergeSide = {
  id: string;
  name: string | null;
  created_at: string;
  shop: string | null;
  listings: number;
  orders: number;
  favorites: number;
  addresses: number;
  points: number;
};
export type MergePreview = {
  from: MergeSide;
  to: MergeSide;
  telegram_id: number;
  telegram_username: string | null;
  to_email: string;
  conflict: boolean;
};

const mergeErrors: Record<string, string> = {
  'not allowed': 'Объединять аккаунты может только владелец.',
  'telegram and email required': 'Укажите Telegram и почту.',
  'telegram account not found': 'Аккаунт Telegram не найден. Человек должен хотя бы раз открыть мини-приложение.',
  'several telegram accounts match, use the numeric id': 'Под этот ник подходит несколько аккаунтов, укажите числовой id Telegram.',
  'email account not found': 'Аккаунт с этой почтой не найден. Человек должен хотя бы раз войти через Google или Apple.',
  'target is a telegram account': 'Почта принадлежит аккаунту Telegram, нужна почта Google или Apple.',
  'same account': 'Это один и тот же аккаунт.',
  'both accounts have a shop': 'Магазин есть в обоих аккаунтах. Сначала удалите лишний магазин.',
  'target is not active': 'Аккаунт Google/Apple заблокирован или удалён.',
  'source is an admin': 'Аккаунт Telegram — администратор, его нельзя объединять.',
};

function mergeError(e: { message?: string } | null): Error {
  const key = Object.keys(mergeErrors).find((k) => e?.message?.includes(k));
  return new Error(key ? mergeErrors[key] : 'Не получилось. Попробуйте ещё раз.');
}

export async function previewMerge(telegram: string, email: string): Promise<MergePreview> {
  const { data, error } = await supabase.rpc('admin_merge_preview', { p_telegram: telegram, p_email: email });
  if (error) throw mergeError(error);
  return data as MergePreview;
}

export async function mergeAccounts(from: string, to: string) {
  const { error } = await supabase.rpc('admin_merge_accounts', { p_from: from, p_to: to });
  if (error) throw mergeError(error);
}

// Реестр всех зарегистрированных магазинов (читается напрямую, админу открыт RLS на sellers/listings/подписки).
export type AdminShopRow = {
  id: string;
  name: string;
  type: string;
  status: string;
  created_at: string;
  verified_at: string | null;
  address: string | null;
  instagram: string | null;
  contact_whatsapp: string | null;
  contact_telegram: string | null;
  phone: string | null;
  plan: string | null;
  listings_total: number;
  listings_active: number;
};

export async function adminAllShops(): Promise<AdminShopRow[]> {
  const sellersRes = await supabase
    .from('sellers')
    .select(
      'id,name,type,status,created_at,verified_at,address,instagram,contact_whatsapp,contact_telegram,is_demo,' +
        'listings(status),shop_verification_requests(phone,created_at)',
    )
    .eq('type', 'shop')
    .eq('is_demo', false)
    .order('created_at', { ascending: false })
    .limit(500);
  if (sellersRes.error) throw sellersRes.error;
  const subsRes = await supabase
    .from('seller_subscriptions')
    .select('seller_id,plan_id,ends_at')
    .eq('status', 'active')
    .gt('ends_at', new Date().toISOString());
  const planBySeller = new Map<string, string>();
  for (const s of (subsRes.data ?? []) as { seller_id: string; plan_id: string }[]) planBySeller.set(s.seller_id, s.plan_id);

  type Raw = Omit<AdminShopRow, 'phone' | 'plan' | 'listings_total' | 'listings_active'> & {
    listings: { status: string }[] | null;
    shop_verification_requests: { phone: string; created_at: string }[] | null;
  };
  return ((sellersRes.data ?? []) as unknown as Raw[]).map((s) => {
    const reqs = [...(s.shop_verification_requests ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const { listings, shop_verification_requests: _r, ...rest } = s;
    return {
      ...rest,
      phone: reqs[0]?.phone ?? null,
      plan: planBySeller.get(s.id) ?? null,
      listings_total: listings?.length ?? 0,
      listings_active: listings?.filter((l) => l.status === 'active').length ?? 0,
    };
  });
}

export type UsersStats = {
  total: number;
  new_1d: number;
  new_7d: number;
  new_30d: number;
  dau: number;
  wau: number;
  mau: number;
  blocked: number;
  by_provider: Record<string, number>;
  by_platform: Record<string, number>;
  by_onboarding: Record<string, number>;
  by_gender: Record<string, number>;
  with_orders: number;
  with_favorites: number;
  with_swipes: number;
  daily_signups: { day: string; n: number }[];
};

export async function adminUsersStats(): Promise<UsersStats> {
  const { data, error } = await supabase.rpc('admin_users_stats');
  if (error) throw error;
  return data as UsersStats;
}

export type AdminUserRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  provider: string;
  tg: string | null;
  platform: string | null;
  gender: string | null;
  onboarding_status: string;
  status: string;
  orders: number;
  favorites: number;
};

export async function adminUsersList(search: string, offset = 0, limit = 50): Promise<{ total: number; rows: AdminUserRow[] }> {
  const { data, error } = await supabase.rpc('admin_users_list', { p_search: search || null, p_limit: limit, p_offset: offset });
  if (error) throw error;
  return data as { total: number; rows: AdminUserRow[] };
}

/** App launches (event `app_open`, sent on start and on return after 30+ minutes), last 14 days. Admins read events directly. */
export type LaunchStats = {
  today: number;
  week: number;
  devicesToday: number;
  devicesWeek: number;
  signedInShare: number;
  byPlatform: Record<string, number>;
  daily: { day: string; n: number; devices: number }[];
};

export async function adminLaunchStats(): Promise<LaunchStats> {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data, error } = await supabase
    .from('events')
    .select('created_at, anon_id, user_id, platform, props')
    .eq('name', 'app_open')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(20000);
  if (error) throw error;
  type Row = { created_at: string; anon_id: string | null; user_id: string | null; platform: string | null; props: { tg?: boolean } | null };
  const rows = (data ?? []) as Row[];
  const dayKey = (iso: string) => new Date(new Date(iso).getTime() + 6 * 3600000).toISOString().slice(0, 10); // Bishkek UTC+6
  const today = dayKey(new Date().toISOString());
  const weekAgo = Date.now() - 7 * 86400000;
  const device = (r: Row) => r.anon_id ?? r.user_id ?? 'unknown';
  const week = rows.filter((r) => new Date(r.created_at).getTime() >= weekAgo);
  const todays = rows.filter((r) => dayKey(r.created_at) === today);
  const byPlatform: Record<string, number> = {};
  for (const r of week) {
    const k = r.props?.tg ? 'telegram' : r.platform ?? 'unknown';
    byPlatform[k] = (byPlatform[k] ?? 0) + 1;
  }
  const days = new Map<string, { n: number; devices: Set<string> }>();
  for (let i = 13; i >= 0; i--) days.set(dayKey(new Date(Date.now() - i * 86400000).toISOString()), { n: 0, devices: new Set() });
  for (const r of rows) {
    const d = days.get(dayKey(r.created_at));
    if (d) {
      d.n += 1;
      d.devices.add(device(r));
    }
  }
  return {
    today: todays.length,
    week: week.length,
    devicesToday: new Set(todays.map(device)).size,
    devicesWeek: new Set(week.map(device)).size,
    signedInShare: week.length ? Math.round((week.filter((r) => r.user_id).length / week.length) * 100) : 0,
    byPlatform,
    daily: [...days.entries()].map(([day, v]) => ({ day, n: v.n, devices: v.devices.size })),
  };
}
