-- Seller plans: how many listings a seller may publish per period, how many photos per listing,
-- and whether a product video is allowed. Limits are enforced here, in the database, so a
-- modified client cannot bypass them. Plans are paid by QR transfer and confirmed by an admin,
-- the same way as orders.

-- ---------------------------------------------------------------------------
-- Plans (editable by owner/finance in the admin section)
-- ---------------------------------------------------------------------------
create table public.seller_plans (
  id text primary key,                                   -- 'free' is the fallback for everyone
  name text not null,
  description text,
  price_minor bigint not null default 0 check (price_minor >= 0),
  currency text not null default 'KGS',
  duration_days int not null default 30 check (duration_days > 0),       -- how long a paid plan lasts
  listings_limit int not null check (listings_limit >= 0),               -- new listings per window
  listings_period_days int not null check (listings_period_days > 0),    -- rolling window, days
  max_photos int not null check (max_photos between 1 and 10),
  video_allowed boolean not null default false,
  max_video_seconds int not null default 0 check (max_video_seconds >= 0),
  sort int not null default 0,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  check (id <> 'free' or (price_minor = 0 and is_active))
);

create trigger seller_plans_touch before update on public.seller_plans
for each row execute function public.touch_updated_at();

insert into public.seller_plans
  (id, name, description, price_minor, duration_days, listings_limit, listings_period_days, max_photos, video_allowed, max_video_seconds, sort)
values
  ('free', 'Старт', 'Чтобы попробовать: один букет в неделю', 0, 30, 1, 7, 2, false, 0, 0),
  ('plus', 'Плюс', 'Для тех, кто продаёт регулярно', 49000, 30, 15, 30, 6, false, 0, 1),
  ('pro', 'Про', 'Для магазинов: больше букетов, 10 фото и видео', 149000, 30, 60, 30, 10, true, 30, 2)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Subscriptions = plan purchases. 'active' rows count while now() is in [starts_at, ends_at).
-- ---------------------------------------------------------------------------
create table public.seller_subscriptions (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 5001) unique,
  seller_id uuid not null references public.sellers(id) on delete cascade,
  plan_id text not null references public.seller_plans(id),
  amount_minor bigint not null,
  currency text not null default 'KGS',
  duration_days int not null,
  payment_account_id uuid references public.payment_accounts(id),
  status text not null default 'created'
    check (status in ('created', 'awaiting_confirmation', 'active', 'rejected', 'cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  claimed_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles(id),
  admin_note text,
  created_at timestamptz not null default now()
);
create index seller_subscriptions_seller_idx on public.seller_subscriptions(seller_id, created_at desc);
create index seller_subscriptions_status_idx on public.seller_subscriptions(status, created_at);

alter table public.seller_plans enable row level security;
alter table public.seller_subscriptions enable row level security;

create policy "plans readable" on public.seller_plans for select using (is_active or public.is_admin());
create policy "finance edits plans" on public.seller_plans for update
  using (public.is_admin(array['finance'])) with check (public.is_admin(array['finance']));

create policy "own subscriptions read" on public.seller_subscriptions for select
  using (seller_id = public.my_seller_id() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Current plan and usage
-- ---------------------------------------------------------------------------
create or replace function public.seller_plan(p_seller uuid)
returns public.seller_plans
language plpgsql stable security definer set search_path = public as $$
declare
  pl public.seller_plans;
begin
  select p.* into pl
  from public.seller_subscriptions s
  join public.seller_plans p on p.id = s.plan_id
  where s.seller_id = p_seller and s.status = 'active'
    and s.starts_at <= now() and s.ends_at > now()
  order by p.sort desc
  limit 1;
  if pl.id is null then
    select * into pl from public.seller_plans where id = 'free';
  end if;
  return pl;
end;
$$;

-- Listings that count against the plan: created within the window, except rejected ones
-- (a moderation rejection should not burn the seller's quota).
create or replace function public.seller_listings_used(p_seller uuid, p_days int)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.listings
  where seller_id = p_seller
    and created_at > now() - make_interval(days => p_days)
    and status <> 'rejected';
$$;

-- Everything the sell screen needs in one call.
create or replace function public.my_seller_plan()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_seller uuid := public.my_seller_id();
  pl public.seller_plans;
  v_used int;
  v_next timestamptz;
  v_until timestamptz;
  v_pending jsonb;
begin
  if v_seller is null then
    select * into pl from public.seller_plans where id = 'free';
    return jsonb_build_object('plan', to_jsonb(pl), 'used', 0, 'remaining', pl.listings_limit,
                              'next_slot_at', null, 'active_until', null, 'pending', null);
  end if;
  pl := public.seller_plan(v_seller);
  v_used := public.seller_listings_used(v_seller, pl.listings_period_days);
  if v_used >= pl.listings_limit then
    -- the moment enough old listings leave the window to free one slot
    select created_at + make_interval(days => pl.listings_period_days) into v_next
    from public.listings
    where seller_id = v_seller and status <> 'rejected'
      and created_at > now() - make_interval(days => pl.listings_period_days)
    order by created_at
    offset greatest(v_used - pl.listings_limit, 0) limit 1;
  end if;
  if pl.id <> 'free' then
    select max(ends_at) into v_until from public.seller_subscriptions
    where seller_id = v_seller and plan_id = pl.id and status = 'active' and ends_at > now();
  end if;
  select jsonb_build_object('id', s.id, 'plan_id', s.plan_id, 'status', s.status, 'number', s.number)
  into v_pending
  from public.seller_subscriptions s
  where s.seller_id = v_seller and s.status in ('created', 'awaiting_confirmation')
  order by s.created_at desc limit 1;

  return jsonb_build_object(
    'plan', to_jsonb(pl),
    'used', v_used,
    'remaining', greatest(pl.listings_limit - v_used, 0),
    'next_slot_at', v_next,
    'active_until', v_until,
    'pending', v_pending);
end;
$$;

-- ---------------------------------------------------------------------------
-- Enforcement: listing quota
-- ---------------------------------------------------------------------------
create or replace function public.enforce_listing_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  pl public.seller_plans;
begin
  if public.is_admin(array['operator']) then return new; end if;
  select user_id into v_user from public.sellers where id = new.seller_id;
  if v_user is null then return new; end if;               -- demo seller
  perform pg_advisory_xact_lock(hashtext('listing_quota:' || new.seller_id::text));
  pl := public.seller_plan(new.seller_id);
  if public.seller_listings_used(new.seller_id, pl.listings_period_days) >= pl.listings_limit then
    raise exception 'plan_limit_listings'
      using hint = format('Тариф «%s»: новых букетов не больше %s за %s дн.', pl.name, pl.listings_limit, pl.listings_period_days);
  end if;
  return new;
end;
$$;
create trigger listings_quota before insert on public.listings
for each row execute function public.enforce_listing_quota();

-- ---------------------------------------------------------------------------
-- Enforcement: photos and video per listing
-- ---------------------------------------------------------------------------
alter table public.listing_photos add column if not exists kind text not null default 'photo'
  check (kind in ('photo', 'video'));
alter table public.listing_photos add column if not exists duration_seconds int;
create unique index if not exists listing_photos_one_video on public.listing_photos(listing_id) where kind = 'video';

create or replace function public.enforce_listing_media()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid;
  v_user uuid;
  pl public.seller_plans;
  v_photos int;
begin
  if public.is_admin(array['operator']) then return new; end if;
  select l.seller_id, s.user_id into v_seller, v_user
  from public.listings l join public.sellers s on s.id = l.seller_id
  where l.id = new.listing_id;
  if v_user is null then return new; end if;               -- demo seller
  -- files must come from the seller's own storage folder
  if split_part(new.storage_path, '/', 1) <> v_user::text then
    raise exception 'media_path_not_owned';
  end if;
  perform pg_advisory_xact_lock(hashtext('listing_media:' || new.listing_id::text));
  pl := public.seller_plan(v_seller);
  if new.kind = 'photo' then
    select count(*) into v_photos from public.listing_photos
    where listing_id = new.listing_id and kind = 'photo' and id <> new.id;
    if v_photos >= pl.max_photos then
      raise exception 'plan_limit_photos'
        using hint = format('Тариф «%s»: до %s фото в объявлении.', pl.name, pl.max_photos);
    end if;
  else
    if not pl.video_allowed then
      raise exception 'plan_no_video' using hint = format('Видео недоступно на тарифе «%s».', pl.name);
    end if;
    if new.duration_seconds is not null and new.duration_seconds > pl.max_video_seconds then
      raise exception 'plan_video_too_long'
        using hint = format('Видео до %s секунд.', pl.max_video_seconds);
    end if;
  end if;
  return new;
end;
$$;
create trigger listing_media_limits before insert or update on public.listing_photos
for each row execute function public.enforce_listing_media();

-- Storage for videos: separate public bucket, 50 MB per file (the Supabase free plan maximum).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-videos', 'listing-videos', true, 52428800, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create or replace function public.my_plan_allows_video()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((public.seller_plan(public.my_seller_id())).video_allowed, false)
         and public.my_seller_id() is not null;
$$;

create policy "own uploads: listing videos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-videos'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.my_plan_allows_video());
create policy "own deletes: listing videos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-videos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Cards: photos are photo rows only; the video (if any) is a separate field.
-- Dependent SQL functions (get_feed, get_listing, search_listings, my_favorites) are
-- late-bound and pick up the new column automatically.
-- ---------------------------------------------------------------------------
drop function if exists public.listing_cards(uuid[]);
create function public.listing_cards(p_ids uuid[])
returns table (
  id uuid, title text, description text, composition text,
  price_minor bigint, old_price_minor bigint, currency text,
  condition text, received_at date,
  pickup_available boolean, delivery_available boolean, delivery_price_minor bigint,
  status text, available_qty int,
  seller_id uuid, seller_name text, seller_type text, seller_is_demo boolean,
  district_name text, photos text[], video text, tags jsonb, published_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.title, l.description, l.composition,
         l.price_minor, l.old_price_minor, l.currency,
         l.condition, l.received_at,
         l.pickup_available, l.delivery_available, l.delivery_price_minor,
         l.status, public.listing_available_qty(l.id),
         s.id, s.name, s.type, s.is_demo,
         d.name_ru,
         coalesce((select array_agg(p.storage_path order by p.position) from public.listing_photos p
                   where p.listing_id = l.id and p.kind = 'photo'), '{}'),
         (select p.storage_path from public.listing_photos p where p.listing_id = l.id and p.kind = 'video' limit 1),
         coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'slug', t.slug, 'name', t.name_ru) order by t.kind, t.sort)
                   from public.listing_tags lt join public.taxonomy t on t.id = lt.taxonomy_id
                   where lt.listing_id = l.id), '[]'::jsonb),
         l.published_at
  from public.listings l
  join public.sellers s on s.id = l.seller_id
  left join public.districts d on d.id = coalesce(l.district_id, s.district_id)
  where l.id = any(p_ids);
$$;

-- ---------------------------------------------------------------------------
-- Buying a plan: QR transfer -> "I paid" -> admin confirms
-- ---------------------------------------------------------------------------
create or replace function public.request_seller_plan(p_plan text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.my_seller_id();
  pl public.seller_plans;
  v_id uuid;
begin
  if v_seller is null then raise exception 'seller required'; end if;
  select * into pl from public.seller_plans where id = p_plan and is_active;
  if pl.id is null or pl.price_minor = 0 then raise exception 'plan not available'; end if;
  -- one open request at a time; an unpaid one is replaced
  update public.seller_subscriptions set status = 'cancelled'
  where seller_id = v_seller and status = 'created';
  if exists (select 1 from public.seller_subscriptions where seller_id = v_seller and status = 'awaiting_confirmation') then
    raise exception 'payment already awaiting confirmation';
  end if;
  insert into public.seller_subscriptions (seller_id, plan_id, amount_minor, currency, duration_days, payment_account_id)
  values (v_seller, pl.id, pl.price_minor, pl.currency, pl.duration_days, public.pick_payment_account(pl.price_minor))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.get_plan_payment(p_sub uuid)
returns table (id uuid, number bigint, plan_id text, plan_name text, amount_minor bigint, currency text,
               duration_days int, status text, qr_image_path text, bank text, holder_name text,
               reference text, starts_at timestamptz, ends_at timestamptz, admin_note text)
language sql stable security definer set search_path = public as $$
  select s.id, s.number, s.plan_id, p.name, s.amount_minor, s.currency, s.duration_days, s.status,
         a.qr_image_path, a.bank, a.holder_name, 'Reflora T' || s.number::text,
         s.starts_at, s.ends_at, s.admin_note
  from public.seller_subscriptions s
  join public.seller_plans p on p.id = s.plan_id
  left join public.payment_accounts a on a.id = s.payment_account_id
  where s.id = p_sub and (s.seller_id = public.my_seller_id() or public.is_admin());
$$;

create or replace function public.claim_plan_payment(p_sub uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.seller_subscriptions set status = 'awaiting_confirmation', claimed_at = now()
  where id = p_sub and seller_id = public.my_seller_id() and status = 'created';
  if not found then raise exception 'subscription is not awaiting payment'; end if;
end;
$$;

create or replace function public.cancel_plan_request(p_sub uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.seller_subscriptions set status = 'cancelled'
  where id = p_sub and seller_id = public.my_seller_id() and status = 'created';
  if not found then raise exception 'subscription cannot be cancelled'; end if;
end;
$$;

-- Paying again for the same plan extends it; a different plan starts now.
create or replace function public.confirm_plan_payment(p_sub uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.seller_subscriptions;
  v_start timestamptz;
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  select * into s from public.seller_subscriptions where id = p_sub for update;
  if s.id is null or s.status not in ('created', 'awaiting_confirmation') then
    raise exception 'subscription is not awaiting payment';
  end if;
  select greatest(now(), coalesce(max(ends_at), now())) into v_start
  from public.seller_subscriptions
  where seller_id = s.seller_id and plan_id = s.plan_id and status = 'active' and ends_at > now();
  update public.seller_subscriptions
  set status = 'active', starts_at = v_start, ends_at = v_start + make_interval(days => s.duration_days),
      confirmed_at = now(), confirmed_by = auth.uid(), admin_note = p_note
  where id = s.id;
  perform public.audit('confirm_plan_payment', 'seller_subscription', s.id::text,
                       jsonb_build_object('plan', s.plan_id, 'amount', s.amount_minor, 'note', p_note));
end;
$$;

create or replace function public.reject_plan_payment(p_sub uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  update public.seller_subscriptions set status = 'rejected', admin_note = coalesce(p_note, 'Оплата не найдена')
  where id = p_sub and status in ('created', 'awaiting_confirmation');
  if not found then raise exception 'subscription is not awaiting payment'; end if;
  perform public.audit('reject_plan_payment', 'seller_subscription', p_sub::text, jsonb_build_object('note', p_note));
end;
$$;

-- Admin: plan payments to check (with seller name) in one call.
create or replace function public.admin_plan_payments(p_filter text default 'check')
returns table (id uuid, number bigint, status text, plan_id text, plan_name text, amount_minor bigint,
               seller_name text, account_label text, created_at timestamptz, claimed_at timestamptz,
               starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query
  select s.id, s.number, s.status, s.plan_id, p.name, s.amount_minor, se.name, a.label,
         s.created_at, s.claimed_at, s.starts_at, s.ends_at
  from public.seller_subscriptions s
  join public.seller_plans p on p.id = s.plan_id
  join public.sellers se on se.id = s.seller_id
  left join public.payment_accounts a on a.id = s.payment_account_id
  where case p_filter
          when 'check' then s.status = 'awaiting_confirmation'
          when 'active' then s.status = 'active' and s.ends_at > now()
          else true end
  order by s.created_at desc
  limit 200;
end;
$$;

revoke execute on function public.enforce_listing_quota() from public, anon, authenticated;
revoke execute on function public.enforce_listing_media() from public, anon, authenticated;
revoke execute on function public.seller_listings_used(uuid, int) from public, anon, authenticated;
revoke execute on function public.seller_plan(uuid) from public, anon;
