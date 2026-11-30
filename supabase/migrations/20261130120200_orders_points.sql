-- Orders, payments, payouts, points ledger, referrals, tasks, analytics events, admin audit log.
-- Orders, payments, payouts and points are separate records with their own statuses.
-- Clients never write these tables directly: all changes go through security-definer RPCs.

create table public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null,                         -- internal name shown in admin
  bank text,
  holder_name text,
  qr_image_path text not null,                 -- storage path in bucket 'payment-qr'
  is_active boolean not null default true,
  weight int not null default 1 check (weight > 0),
  daily_limit_minor bigint,                    -- optional soft cap per day
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  buyer_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.sellers(id),
  listing_id uuid not null references public.listings(id),
  recipient_user_id uuid references public.profiles(id),
  delivery_type text not null check (delivery_type in ('pickup', 'delivery_recipient', 'delivery_buyer')),
  delivery_address_id uuid references public.addresses(id),
  delivery_asap boolean not null default true,
  delivery_at timestamptz,
  card_note text,
  comment text,
  item_price_minor bigint not null,
  delivery_price_minor bigint not null default 0,
  total_minor bigint not null,
  currency text not null default 'KGS',
  commission_rate numeric(6, 4) not null default 0,   -- snapshot at order time
  commission_minor bigint not null default 0,
  payment_mode text not null default 'platform' check (payment_mode in ('platform', 'direct')),
  status text not null default 'created' check (status in (
    'created', 'awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup',
    'completed', 'cancelled', 'refunded', 'disputed')),
  reserved_until timestamptz,
  feed_source text,
  share_code text references public.share_links(code),
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);
create index orders_buyer_idx on public.orders(buyer_id, created_at desc);
create index orders_seller_idx on public.orders(seller_id, created_at desc);
create index orders_status_idx on public.orders(status, created_at desc);

create trigger orders_touch before update on public.orders
for each row execute function public.touch_updated_at();

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid references public.profiles(id),
  actor_role text not null,                    -- 'buyer' | 'seller' | 'admin' | 'system'
  reason text,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history(order_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null default 'qr_manual',
  payment_account_id uuid references public.payment_accounts(id),
  amount_minor bigint not null,
  currency text not null default 'KGS',
  status text not null default 'pending'
    check (status in ('pending', 'claimed', 'confirmed', 'rejected', 'refunded')),
  provider_ref text,
  admin_note text,
  claimed_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles(id),
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);
create index payments_order_idx on public.payments(order_id);
create index payments_status_idx on public.payments(status, created_at);

create table public.seller_payouts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id),
  order_id uuid not null unique references public.orders(id),
  amount_minor bigint not null,
  currency text not null default 'KGS',
  status text not null default 'owed' check (status in ('owed', 'paid', 'cancelled')),
  paid_at timestamptz,
  paid_by uuid references public.profiles(id),
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Referrals and points (accumulation only in MVP; no spending, no cash value)
-- ---------------------------------------------------------------------------
create table public.referrals (
  referee_id uuid primary key references public.profiles(id) on delete cascade,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  share_code text references public.share_links(code),
  attributed_at timestamptz not null default now(),
  expires_at timestamptz,                      -- null = no expiry
  check (referee_id <> referrer_id)
);
create index referrals_referrer_idx on public.referrals(referrer_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  reward_min int not null check (reward_min >= 0),
  reward_max int not null,
  per_user_limit int not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (reward_max >= reward_min)
);

create table public.task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  proof_url text,
  proof_image_path text,
  comment text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reward int,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);
create index task_submissions_status_idx on public.task_submissions(status, created_at);

-- Single append-only ledger. Balance = sum of rows. Errors are fixed by reversal rows.
create table public.points_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount int not null check (amount <> 0),
  source text not null check (source in ('referral', 'task', 'adjustment', 'reversal')),
  order_id uuid references public.orders(id),
  task_submission_id uuid references public.task_submissions(id),
  reverses_id bigint references public.points_ledger(id),
  rule_version bigint references public.settings(id),   -- settings row that defined the rule
  reason text,
  available_at timestamptz not null default now(),       -- pending until this moment
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index points_ledger_user_idx on public.points_ledger(user_id, created_at desc);
-- One referral accrual per order, one reward per task submission, one reversal per row.
create unique index points_referral_once on public.points_ledger(order_id) where source = 'referral';
create unique index points_task_once on public.points_ledger(task_submission_id) where source = 'task';
create unique index points_reversal_once on public.points_ledger(reverses_id) where reverses_id is not null;

create or replace view public.points_balances
with (security_invoker = true) as
select
  user_id,
  coalesce(sum(amount) filter (where available_at <= now() or amount < 0), 0)::int as available,
  coalesce(sum(amount) filter (where available_at > now() and amount > 0), 0)::int as pending,
  coalesce(sum(amount) filter (where amount > 0 and source <> 'reversal'), 0)::int as earned_total
from public.points_ledger
group by user_id;

-- ---------------------------------------------------------------------------
-- Analytics and audit
-- ---------------------------------------------------------------------------
create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  anon_id text,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  platform text,                               -- 'web' | 'ios' | 'android'
  created_at timestamptz not null default now()
);
create index events_name_time_idx on public.events(name, created_at desc);
create index events_user_idx on public.events(user_id, created_at desc);

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles(id),
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_audit_log(admin_id, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke execute on function public.audit(text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: read-only for parties; all writes via RPC (security definer)
-- ---------------------------------------------------------------------------
alter table public.payment_accounts enable row level security;
alter table public.orders enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.seller_payouts enable row level security;
alter table public.referrals enable row level security;
alter table public.tasks enable row level security;
alter table public.task_submissions enable row level security;
alter table public.points_ledger enable row level security;
alter table public.events enable row level security;
alter table public.admin_audit_log enable row level security;

create policy "admins read payment accounts" on public.payment_accounts for select using (public.is_admin());
create policy "finance manages payment accounts" on public.payment_accounts for all
  using (public.is_admin(array['finance'])) with check (public.is_admin(array['finance']));

create policy "parties read orders" on public.orders for select
  using (buyer_id = auth.uid() or seller_id = public.my_seller_id() or public.is_admin());
create policy "parties read order history" on public.order_status_history for select
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = auth.uid() or o.seller_id = public.my_seller_id())) or public.is_admin());
create policy "buyer and admin read payments" on public.payments for select
  using (exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = auth.uid()) or public.is_admin());
create policy "seller and admin read payouts" on public.seller_payouts for select
  using (seller_id = public.my_seller_id() or public.is_admin());

create policy "own referrals read" on public.referrals for select
  using (referrer_id = auth.uid() or referee_id = auth.uid() or public.is_admin());

create policy "active tasks readable" on public.tasks for select using (is_active or public.is_admin());
create policy "admins manage tasks" on public.tasks for all
  using (public.is_admin(array['operator'])) with check (public.is_admin(array['operator']));

create policy "own submissions read" on public.task_submissions for select using (user_id = auth.uid() or public.is_admin());
create policy "submit task" on public.task_submissions for insert
  with check (user_id = auth.uid() and status = 'pending' and reward is null and reviewed_by is null);

create policy "own points read" on public.points_ledger for select using (user_id = auth.uid() or public.is_admin());

create policy "write events" on public.events for insert with check (user_id is null or user_id = auth.uid());
create policy "admins read events" on public.events for select using (public.is_admin());

create policy "admins read audit" on public.admin_audit_log for select using (public.is_admin(array['owner']));
