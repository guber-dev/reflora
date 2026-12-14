-- Gifts to other people, several wishlists, saved recipients (2026-12-14).
-- Money logic is untouched: create_order only gains a 'delivery_gift' branch (no address check, normal delivery price).

-- Recipient data lives apart from orders: RLS on, no policies, so neither buyer nor seller can read it by SELECT.
-- Only definer functions (get_order_delivery_info for the shop, my_gifts for the recipient) return it.
create table if not exists public.order_gifts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  name text,
  phone text,
  address text,
  surprise boolean not null default false,
  anonymous boolean not null default false
);
alter table public.order_gifts enable row level security;
alter table public.orders drop constraint if exists orders_delivery_type_check;
alter table public.orders add constraint orders_delivery_type_check
  check (delivery_type in ('pickup', 'delivery_recipient', 'delivery_buyer', 'delivery_gift'));

create or replace function public.create_order(
  p_listing uuid,
  p_delivery_type text,
  p_recipient uuid default null,
  p_address uuid default null,
  p_asap boolean default true,
  p_delivery_at timestamptz default null,
  p_card_note text default null,
  p_comment text default null,
  p_feed_source text default null,
  p_share_code text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  l public.listings;
  s public.sellers;
  v_address uuid;
  v_delivery bigint := 0;
  v_rate numeric;
  v_mode text;
  v_order uuid;
  v_reserve int;
  v_account uuid;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if exists (select 1 from public.profiles where id = v_me and status <> 'active') then raise exception 'account blocked'; end if;
  perform public.expire_stale_orders();

  select * into l from public.listings where id = p_listing for update;
  if l.id is null or l.status <> 'active' then raise exception 'listing not available'; end if;
  select * into s from public.sellers where id = l.seller_id;
  if s.status <> 'active' then raise exception 'seller not available'; end if;
  if s.user_id = v_me then raise exception 'cannot buy your own listing'; end if;
  if public.listing_available_qty(l.id) < 1 then raise exception 'listing reserved'; end if;

  if p_delivery_type = 'pickup' then
    if not l.pickup_available then raise exception 'pickup not available'; end if;
  elsif p_delivery_type = 'delivery_recipient' then
    if not l.delivery_available then raise exception 'delivery not available'; end if;
    if p_recipient is null then raise exception 'recipient required'; end if;
    if not exists (select 1 from public.recipient_delivery_options(p_recipient) o where o.can_deliver) then
      raise exception 'recipient does not accept deliveries from you';
    end if;
    select a.id into v_address from public.addresses a
    where a.user_id = p_recipient and a.deleted_at is null
    order by a.is_default desc, a.created_at limit 1;
    v_delivery := l.delivery_price_minor;
  elsif p_delivery_type = 'delivery_gift' then
    -- gift to someone else: the address is attached afterwards by set_order_gift and is never shown to the giver
    if not l.delivery_available then raise exception 'delivery not available'; end if;
    v_delivery := l.delivery_price_minor;
  elsif p_delivery_type = 'delivery_buyer' then
    if not l.delivery_available then raise exception 'delivery not available'; end if;
    select a.id into v_address from public.addresses a
    where a.id = p_address and a.user_id = v_me and a.deleted_at is null;
    if v_address is null then raise exception 'address required'; end if;
    v_delivery := l.delivery_price_minor;
  else
    raise exception 'unknown delivery type';
  end if;

  v_rate := public.setting_num('commission.' || s.commission_category, public.setting_num('commission.default', 0)) / 100;
  v_mode := coalesce(public.get_setting('payment.mode') #>> '{}', 'platform');
  v_reserve := public.setting_num('order.reserve_minutes', 30)::int;

  -- new: direct mode needs the seller's own QR or requisites
  if v_mode = 'direct' then
    v_rate := 0;  -- Flava takes no commission when the buyer pays the shop directly
    if not exists (select 1 from public.seller_payment_details where seller_id = s.id) then
      raise exception 'seller payment details missing';
    end if;
  end if;

  insert into public.orders(
    buyer_id, seller_id, listing_id, recipient_user_id, delivery_type, delivery_address_id,
    delivery_asap, delivery_at, card_note, comment,
    item_price_minor, delivery_price_minor, total_minor, currency,
    commission_rate, commission_minor, payment_mode, status, reserved_until, feed_source, share_code)
  values (
    v_me, s.id, l.id, p_recipient, p_delivery_type, v_address,
    coalesce(p_asap, true), p_delivery_at, left(p_card_note, 300), left(p_comment, 500),
    l.price_minor, v_delivery, l.price_minor + v_delivery, l.currency,
    v_rate, floor(l.price_minor * v_rate)::bigint, v_mode, 'created', now() + make_interval(mins => v_reserve),
    p_feed_source, (select code from public.share_links where code = p_share_code))
  returning id into v_order;

  if v_mode = 'platform' then
    v_account := public.pick_payment_account(l.price_minor + v_delivery);
  end if;
  insert into public.payments(order_id, method, payment_account_id, amount_minor, currency)
  values (v_order, case when v_mode = 'platform' then 'qr_manual' else 'direct_to_seller' end,
          v_account, l.price_minor + v_delivery, l.currency);

  perform public.log_order_status(v_order, null, 'created', 'buyer');
  return v_order;
end;
$$;

create or replace function public.get_order_delivery_info(p_order uuid, p_reason text default null)
returns table (recipient_name text, phone text, address_line text, district_name text, address_comment text)
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_target uuid;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'order not found'; end if;
  if public.is_admin(array['operator']) then
    if p_reason is null then raise exception 'reason required'; end if;
    perform public.audit('view_delivery_info', 'order', o.id::text, jsonb_build_object('reason', p_reason));
  elsif o.seller_id = public.my_seller_id() then
    if o.status not in ('paid', 'accepted', 'in_delivery', 'ready_for_pickup') then raise exception 'not available'; end if;
    insert into public.admin_audit_log(admin_id, action, entity, entity_id) values (auth.uid(), 'seller_view_delivery_info', 'order', o.id::text);
  else
    raise exception 'not allowed';
  end if;

  if o.delivery_type = 'delivery_gift' then
    return query select g.name, g.phone, g.address, null::text, null::text from public.order_gifts g where g.order_id = o.id;
    return;
  end if;

  v_target := case when o.delivery_type = 'delivery_recipient' then o.recipient_user_id else o.buyer_id end;
  return query
  select coalesce(c.recipient_name, p.display_name), c.phone, a.address_line, d.name_ru, a.comment
  from public.profiles p
  left join public.private_contacts c on c.user_id = p.id
  left join public.addresses a on a.id = o.delivery_address_id
  left join public.districts d on d.id = a.district_id
  where p.id = v_target;
end;
$$;

-- ---------------------------------------------------------------------------
-- Wishlists: the default one is the existing favourites; extra lists are wishlist_items
-- ---------------------------------------------------------------------------
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  address_id uuid references public.addresses(id) on delete set null,
  hide_address boolean not null default true,       -- the giver never sees the address
  share_code text unique default substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  created_at timestamptz not null default now()
);
create unique index if not exists wishlists_default_idx on public.wishlists(user_id) where is_default;
create index if not exists wishlists_user_idx on public.wishlists(user_id);

create table if not exists public.wishlist_items (
  wishlist_id uuid not null references public.wishlists(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (wishlist_id, listing_id)
);

-- Saved recipients of a giver: «Мама», «Девушка»
create table if not exists public.gift_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  phone text,
  address_line text,
  comment text,
  created_at timestamptz not null default now(),
  deleted_at timestamp with time zone
);
create index if not exists gift_contacts_owner_idx on public.gift_contacts(owner_id) where deleted_at is null;

alter table public.wishlists enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.gift_contacts enable row level security;
drop policy if exists "own wishlists" on public.wishlists;
create policy "own wishlists" on public.wishlists for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own wishlist items" on public.wishlist_items;
create policy "own wishlist items" on public.wishlist_items for all
  using (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid()))
  with check (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid()));
drop policy if exists "own gift contacts" on public.gift_contacts;
create policy "own gift contacts" on public.gift_contacts for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- an address of someone else can never be linked to a wishlist
create or replace function public.wishlists_check_address() returns trigger language plpgsql as $$
begin
  if new.address_id is not null and not exists (select 1 from public.addresses a where a.id = new.address_id and a.user_id = new.user_id and a.deleted_at is null) then
    raise exception 'address not yours';
  end if;
  return new;
end;
$$;
drop trigger if exists wishlists_address_check on public.wishlists;
create trigger wishlists_address_check before insert or update on public.wishlists
  for each row execute function public.wishlists_check_address();

-- share_code and is_default are server-controlled: a client cannot pick a code (e.g. clash with someone's favourites link)
create or replace function public.wishlists_lock_fields() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.share_code := old.share_code;
    new.is_default := old.is_default;
  elsif new.is_default then
    new.share_code := null;
  else
    loop
      new.share_code := substr(md5(random()::text || clock_timestamp()::text), 1, 8);
      exit when not exists (select 1 from public.share_links where code = new.share_code)
        and not exists (select 1 from public.wishlists where share_code = new.share_code);
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists wishlists_lock on public.wishlists;
create trigger wishlists_lock before insert or update on public.wishlists
  for each row execute function public.wishlists_lock_fields();

-- 4: a gift order cannot leave 'created' (payment) without a recipient
create or replace function public.orders_gift_guard() returns trigger language plpgsql as $$
begin
  if new.delivery_type = 'delivery_gift' and old.status = 'created' and new.status not in ('created', 'cancelled')
     and not exists (select 1 from public.order_gifts g where g.order_id = new.id and g.address is not null) then
    raise exception 'gift recipient required';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_gift_guard on public.orders;
create trigger orders_gift_guard before update on public.orders
  for each row execute function public.orders_gift_guard();

create or replace function public.ensure_default_wishlist() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select id into v_id from public.wishlists where user_id = auth.uid() and is_default;
  if v_id is null then
    insert into public.wishlists(user_id, name, is_default, share_code) values (auth.uid(), 'Мой вишлист', true, null) returning id into v_id;
  end if;
  return v_id;
end;
$$;
grant execute on function public.ensure_default_wishlist() to authenticated;

-- internal: find a wishlist by its share code (own code of an extra list, or the favourites code)
create or replace function public._resolve_wishlist(p_code text)
returns table (owner uuid, wl uuid, list_name text, address_id uuid, hide boolean, is_default boolean)
language sql stable security definer set search_path = public as $$
  select r.owner, r.wl, r.list_name, r.address_id, r.hide, r.is_default from (
    select 1 as pri, s.owner_id as owner, w.id as wl, coalesce(w.name, 'Вишлист') as list_name, w.address_id, coalesce(w.hide_address, true) as hide, true as is_default
    from public.share_links s
    left join public.wishlists w on w.user_id = s.owner_id and w.is_default
    where s.code = lower(p_code) and s.target_type = 'favorites'
    union all
    select 2, w.user_id, w.id, w.name, w.address_id, w.hide_address, w.is_default
    from public.wishlists w where w.share_code = lower(p_code)
  ) r order by r.pri limit 1;
$$;
revoke execute on function public._resolve_wishlist(text) from public, anon, authenticated;

-- Public wishlist: bouquets, list name, whether delivery to the owner is possible. The address is shown only when the owner allowed it.
create or replace function public.shared_wishlist_v2(p_code text)
returns table (owner_name text, list_name text, can_deliver boolean, address_text text, card jsonb)
language plpgsql stable security definer set search_path = public as $$
declare r record; v_addr text;
begin
  select * into r from public._resolve_wishlist(p_code);
  if r.owner is null then return; end if;
  if r.address_id is not null and not r.hide and auth.uid() is not null then
    select a.address_line into v_addr from public.addresses a where a.id = r.address_id and a.deleted_at is null;
  end if;
  return query
  select p.display_name, r.list_name,
         exists (select 1 from public.addresses a where a.id = r.address_id and a.deleted_at is null),
         v_addr, to_jsonb(c)
  from public.profiles p
  join lateral (
    select x.listing_id, x.created_at from (
      select wi.listing_id, wi.created_at from public.wishlist_items wi where wi.wishlist_id = r.wl and not r.is_default
      union all
      select f.listing_id, f.created_at from public.favorites f where f.user_id = r.owner and r.is_default
    ) x
  ) it on true
  join lateral public.listing_cards(array[it.listing_id]) c on true
  where p.id = r.owner and p.status = 'active'
  order by it.created_at desc;
end;
$$;
grant execute on function public.shared_wishlist_v2(text) to anon, authenticated;

-- Attach the recipient to a fresh 'delivery_gift' order. With a wishlist code the address is copied on the server and never returned to the giver.
create or replace function public.set_order_gift(
  p_order uuid, p_name text, p_phone text, p_address text, p_wishlist_code text,
  p_surprise boolean default false, p_anonymous boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  r record;
  v_addr text;
  v_name text;
  v_phone text;
  v_recipient uuid := null;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'not allowed'; end if;
  if o.delivery_type <> 'delivery_gift' or o.status <> 'created' then raise exception 'not a gift order'; end if;

  if p_wishlist_code is not null and length(p_wishlist_code) > 0 then
    select * into r from public._resolve_wishlist(p_wishlist_code);
    if r.owner is null then raise exception 'wishlist not found'; end if;
    if r.owner = auth.uid() then raise exception 'own wishlist'; end if;
    if public.is_blocked_between(r.owner, auth.uid()) then raise exception 'recipient does not accept deliveries from you'; end if;
    select a.address_line || coalesce(' (' || nullif(a.comment, '') || ')', '') into v_addr
    from public.addresses a where a.id = r.address_id and a.deleted_at is null;
    if v_addr is null then raise exception 'wishlist has no address'; end if;
    select coalesce(nullif(p_name, ''), p.display_name), coalesce(nullif(p_phone, ''), c.phone) into v_name, v_phone
    from public.profiles p left join public.private_contacts c on c.user_id = p.id where p.id = r.owner;
    v_recipient := r.owner;
  else
    if length(coalesce(trim(p_address), '')) < 5 then raise exception 'address required'; end if;
    v_addr := trim(p_address);
    v_name := nullif(trim(p_name), '');
    v_phone := nullif(trim(p_phone), '');
    if v_name is null then raise exception 'recipient name required'; end if;
  end if;

  update public.orders set recipient_user_id = v_recipient where id = o.id;
  insert into public.order_gifts(order_id, name, phone, address, surprise, anonymous)
  values (o.id, left(v_name, 100), left(v_phone, 40), left(v_addr, 300), coalesce(p_surprise, false), coalesce(p_anonymous, false))
  on conflict (order_id) do update set name = excluded.name, phone = excluded.phone, address = excluded.address,
    surprise = excluded.surprise, anonymous = excluded.anonymous;
end;
$$;
grant execute on function public.set_order_gift(uuid, text, text, text, text, boolean, boolean) to authenticated;

-- Gifts for me: only safe fields. A surprise hides what is inside until delivered, anonymous hides the sender.
create or replace function public.my_gifts()
returns table (id uuid, number bigint, status text, surprise boolean, sender_name text, title text, photo_path text,
               card_note text, delivery_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.status, g.surprise,
         case when g.anonymous then null else pb.display_name end,
         case when g.surprise and o.status <> 'completed' then null else l.title end,
         case when g.surprise and o.status <> 'completed' then null else
           (select lp.storage_path from public.listing_photos lp where lp.listing_id = l.id order by lp.position limit 1) end,
         o.card_note, o.delivery_at, o.created_at
  from public.orders o
  join public.order_gifts g on g.order_id = o.id
  join public.listings l on l.id = o.listing_id
  left join public.profiles pb on pb.id = o.buyer_id
  where o.recipient_user_id = auth.uid() and o.delivery_type = 'delivery_gift'
    and o.status in ('paid', 'accepted', 'in_delivery', 'completed')
  order by o.created_at desc;
$$;
grant execute on function public.my_gifts() to authenticated;
