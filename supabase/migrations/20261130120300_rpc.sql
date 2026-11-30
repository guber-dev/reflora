-- Server-side business logic. Every write to money, points, orders and connections goes through here.
-- Listing availability is computed from open orders, so the listing row itself holds no reservation.

-- listings.reserved_until is left unused (availability is computed from open orders).

create or replace function public.guard_listing_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then
    if new.status = 'active' and old.status not in ('active', 'hidden') then
      new.status := 'pending_review';
    end if;
    if old.status = 'rejected' and new.status <> 'rejected' then
      new.status := 'pending_review';
    end if;
    if new.status = 'sold' and old.status <> 'sold' then
      new.status := old.status;
    end if;
    new.rejection_reason := old.rejection_reason;
    new.seller_id := old.seller_id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create or replace function public.setting_num(setting_key text, fallback numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    case when jsonb_typeof(public.get_setting(setting_key)) = 'number'
         then (public.get_setting(setting_key))::text::numeric end,
    fallback);
$$;

create or replace function public.setting_bool(setting_key text, fallback boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    case when jsonb_typeof(public.get_setting(setting_key)) = 'boolean'
         then (public.get_setting(setting_key))::text::boolean end,
    fallback);
$$;

create or replace function public.setting_row_id(setting_key text)
returns bigint language sql stable security definer set search_path = public as $$
  select id from public.settings
  where key = setting_key and valid_from <= now()
  order by valid_from desc, id desc limit 1;
$$;

create or replace function public.log_order_status(p_order uuid, p_from text, p_to text, p_role text, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.order_status_history(order_id, from_status, to_status, actor_id, actor_role, reason)
  values (p_order, p_from, p_to, auth.uid(), p_role, p_reason);
$$;

-- Cancel unpaid orders whose reservation ran out. Safe to call often.
create or replace function public.expire_stale_orders()
returns int language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  r record;
begin
  for r in
    select id, status from public.orders
    where status = 'created' and reserved_until < now()
    for update skip locked
  loop
    update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Время на оплату истекло'
    where id = r.id;
    update public.payments set status = 'rejected', admin_note = 'expired' where order_id = r.id and status = 'pending';
    insert into public.order_status_history(order_id, from_status, to_status, actor_role, reason)
    values (r.id, r.status, 'cancelled', 'system', 'reservation expired');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Units still free to buy: quantity minus open unpaid orders.
create or replace function public.listing_available_qty(p_listing uuid)
returns int language sql stable security definer set search_path = public as $$
  select greatest(0, l.quantity - (
    select count(*) from public.orders o
    where o.listing_id = l.id
      and (o.status = 'awaiting_confirmation'
           or (o.status = 'created' and o.reserved_until > now()))
  ))::int
  from public.listings l where l.id = p_listing;
$$;

-- ---------------------------------------------------------------------------
-- Share links and referral attribution
-- ---------------------------------------------------------------------------
create or replace function public.create_share_link(p_target_type text, p_target_id uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select code into v_code from public.share_links
  where owner_id = auth.uid() and target_type = p_target_type and target_id is not distinct from p_target_id;
  if v_code is not null then return v_code; end if;
  loop
    v_code := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.share_links where code = v_code);
  end loop;
  insert into public.share_links(code, owner_id, target_type, target_id)
  values (v_code, auth.uid(), p_target_type, p_target_id);
  return v_code;
end;
$$;

-- Public resolution of a share code: what to show and whose link it is (no private data).
create or replace function public.resolve_share_link(p_code text)
returns table (target_type text, target_id uuid, owner_id uuid, owner_name text)
language sql stable security definer set search_path = public as $$
  select s.target_type, s.target_id, s.owner_id, p.display_name
  from public.share_links s join public.profiles p on p.id = s.owner_id
  where s.code = p_code and p.status = 'active';
$$;

-- Called once after sign-up with a share code or personal referral code saved on the device.
create or replace function public.attribute_referral(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_referrer uuid;
  v_share text;
  v_days numeric;
begin
  if v_me is null or p_code is null then return false; end if;
  if not public.setting_bool('mechanics.referrals_enabled', true) then return false; end if;
  if exists (select 1 from public.referrals where referee_id = v_me) then return false; end if;
  -- only genuinely new users: registered in the last 7 days and no orders yet
  if not exists (select 1 from public.profiles where id = v_me and created_at > now() - interval '7 days') then return false; end if;
  if exists (select 1 from public.orders where buyer_id = v_me) then return false; end if;

  select owner_id, code into v_referrer, v_share from public.share_links where code = lower(p_code);
  if v_referrer is null then
    select id into v_referrer from public.profiles where referral_code = upper(p_code);
  end if;
  if v_referrer is null or v_referrer = v_me then return false; end if;

  v_days := public.setting_num('referral.binding_days', null);
  insert into public.referrals(referee_id, referrer_id, share_code, expires_at)
  values (v_me, v_referrer, v_share, case when v_days is null then null else now() + make_interval(days => v_days::int) end);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Connections and permissions
-- ---------------------------------------------------------------------------
create or replace function public.request_connection(p_target uuid, p_kind text default 'gift')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if p_target = auth.uid() then raise exception 'cannot connect to yourself'; end if;
  if public.is_blocked_between(auth.uid(), p_target) then raise exception 'not allowed'; end if;
  select id into v_id from public.connections
  where least(requester_id, addressee_id) = least(auth.uid(), p_target)
    and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_target)
    and status in ('pending', 'active');
  if v_id is not null then return v_id; end if;
  insert into public.connections(requester_id, addressee_id, kind) values (auth.uid(), p_target, coalesce(p_kind, 'gift'))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.respond_connection(p_connection uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.connections
  set status = case when p_accept then 'active' else 'revoked' end, responded_at = now()
  where id = p_connection and addressee_id = auth.uid() and status = 'pending';
  if not found then raise exception 'connection not found'; end if;
end;
$$;

create or replace function public.set_connection_permission(p_connection uuid, p_scope text, p_granted boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.connections where id = p_connection and status = 'active'
                 and auth.uid() in (requester_id, addressee_id)) then
    raise exception 'connection not found';
  end if;
  if p_granted then
    insert into public.connection_permissions(connection_id, grantor_id, scope)
    values (p_connection, auth.uid(), p_scope)
    on conflict do nothing;
  else
    update public.connection_permissions set revoked_at = now()
    where connection_id = p_connection and grantor_id = auth.uid() and scope = p_scope and revoked_at is null;
  end if;
end;
$$;

create or replace function public.revoke_connection(p_connection uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.connections set status = 'revoked', responded_at = now()
  where id = p_connection and auth.uid() in (requester_id, addressee_id) and status in ('pending', 'active');
  update public.connection_permissions set revoked_at = now()
  where connection_id = p_connection and revoked_at is null;
end;
$$;

create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c record;
begin
  if auth.uid() is null or p_user = auth.uid() then raise exception 'not allowed'; end if;
  insert into public.user_blocks(blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  for c in select id from public.connections
           where least(requester_id, addressee_id) = least(auth.uid(), p_user)
             and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user)
             and status in ('pending', 'active')
  loop
    perform public.revoke_connection(c.id);
  end loop;
end;
$$;

-- What a buyer may know about delivering to a recipient: only flags and district, never the address.
create or replace function public.recipient_delivery_options(p_recipient uuid)
returns table (can_deliver boolean, has_address boolean, district_name text, recipient_name text)
language sql stable security definer set search_path = public as $$
  select
    (p.accept_gifts and public.has_permission(p.id, auth.uid(), 'deliver_to_address')
      and exists (select 1 from public.addresses a where a.user_id = p.id and a.deleted_at is null)) as can_deliver,
    exists (select 1 from public.addresses a where a.user_id = p.id and a.deleted_at is null) as has_address,
    (select d.name_ru from public.addresses a left join public.districts d on d.id = a.district_id
      where a.user_id = p.id and a.deleted_at is null order by a.is_default desc, a.created_at limit 1) as district_name,
    p.display_name
  from public.profiles p
  where p.id = p_recipient and p.status = 'active' and auth.uid() is not null;
$$;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create or replace function public.pick_payment_account(p_amount bigint)
returns uuid language sql volatile security definer set search_path = public as $$
  -- spread incoming payments across active QR accounts: least load per weight in the last 24h,
  -- skipping accounts that would exceed their optional daily limit
  select a.id
  from public.payment_accounts a
  left join lateral (
    select coalesce(sum(p.amount_minor), 0) as load
    from public.payments p
    where p.payment_account_id = a.id and p.created_at > now() - interval '24 hours'
      and p.status in ('pending', 'claimed', 'confirmed')
  ) l on true
  where a.is_active
    and (a.daily_limit_minor is null or l.load + p_amount <= a.daily_limit_minor)
  order by l.load::numeric / a.weight, random()
  limit 1;
$$;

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

-- Payment instructions for the buyer of an order.
create or replace function public.get_order_payment(p_order uuid)
returns table (amount_minor bigint, currency text, qr_image_path text, bank text, holder_name text,
               payment_status text, reference text, payment_mode text)
language sql stable security definer set search_path = public as $$
  select p.amount_minor, p.currency, a.qr_image_path, a.bank, a.holder_name, p.status,
         'Reflora ' || o.number::text, o.payment_mode
  from public.orders o
  join public.payments p on p.order_id = o.id
  left join public.payment_accounts a on a.id = p.payment_account_id
  where o.id = p_order and o.buyer_id = auth.uid()
  order by p.created_at desc limit 1;
$$;

create or replace function public.claim_payment(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order and buyer_id = auth.uid() for update;
  if o.id is null then raise exception 'order not found'; end if;
  if o.status <> 'created' or o.reserved_until < now() then raise exception 'order is not awaiting payment'; end if;
  update public.orders set status = 'awaiting_confirmation', reserved_until = null where id = o.id;
  update public.payments set status = 'claimed', claimed_at = now() where order_id = o.id and status = 'pending';
  perform public.log_order_status(o.id, o.status, 'awaiting_confirmation', 'buyer');
end;
$$;

-- Admin (platform mode) or seller (direct mode) confirms that money actually arrived.
create or replace function public.confirm_payment(p_order uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_role text;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'order not found'; end if;
  if public.is_admin(array['finance', 'operator']) then
    v_role := 'admin';
  elsif o.payment_mode = 'direct' and o.seller_id = public.my_seller_id() then
    v_role := 'seller';
  else
    raise exception 'not allowed';
  end if;
  if o.status not in ('created', 'awaiting_confirmation') then raise exception 'order is not awaiting payment'; end if;

  update public.orders set status = 'paid', paid_at = now(), reserved_until = null where id = o.id;
  update public.payments set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid(), admin_note = p_note
  where order_id = o.id and status in ('pending', 'claimed');
  update public.listings set quantity = greatest(quantity - 1, 0) where id = o.listing_id;
  update public.listings set status = 'sold' where id = o.listing_id and quantity = 0;
  perform public.log_order_status(o.id, o.status, 'paid', v_role, p_note);
  if v_role = 'admin' then
    perform public.audit('confirm_payment', 'order', o.id::text, jsonb_build_object('note', p_note, 'amount', o.total_minor));
  end if;
end;
$$;

create or replace function public.reject_payment(p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status <> 'awaiting_confirmation' then raise exception 'order is not awaiting confirmation'; end if;
  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_note, 'Оплата не найдена') where id = o.id;
  update public.payments set status = 'rejected', admin_note = p_note where order_id = o.id and status = 'claimed';
  perform public.log_order_status(o.id, o.status, 'cancelled', 'admin', p_note);
  perform public.audit('reject_payment', 'order', o.id::text, jsonb_build_object('note', p_note));
end;
$$;

-- Referral accrual for a completed order. Idempotent thanks to points_referral_once.
create or replace function public.accrue_referral_points(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  r public.referrals;
  v_percent numeric;
  v_points int;
  v_cap numeric;
  v_hours numeric;
  v_seller_user uuid;
begin
  if not public.setting_bool('mechanics.referrals_enabled', true) then return; end if;
  select * into o from public.orders where id = p_order;
  select * into r from public.referrals where referee_id = o.buyer_id and (expires_at is null or expires_at > now());
  if r.referrer_id is null then return; end if;
  select user_id into v_seller_user from public.sellers where id = o.seller_id;
  if v_seller_user = r.referrer_id then return; end if;          -- no points for buying from the referrer's own shop
  if exists (select 1 from public.profiles where id = r.referrer_id and status <> 'active') then return; end if;

  v_percent := public.setting_num('referral.percent', 5);
  v_points := floor((o.item_price_minor / 100.0) * v_percent / 100)::int;   -- 3000 som * 5% = 150 points
  v_cap := public.setting_num('referral.max_points_per_order', null);
  if v_cap is not null then v_points := least(v_points, v_cap::int); end if;
  if v_points <= 0 then return; end if;
  v_hours := public.setting_num('referral.pending_hours', 24);

  insert into public.points_ledger(user_id, amount, source, order_id, rule_version, reason, available_at)
  values (r.referrer_id, v_points, 'referral', o.id, public.setting_row_id('referral.percent'),
          'Покупка приглашённого, заказ ' || o.number, now() + make_interval(hours => v_hours::int))
  on conflict do nothing;
end;
$$;

-- Seller moves a paid order forward; buyer or admin may confirm receipt.
create or replace function public.advance_order(p_order uuid, p_to text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_role text;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'order not found'; end if;
  if public.is_admin(array['operator']) then v_role := 'admin';
  elsif o.seller_id = public.my_seller_id() then v_role := 'seller';
  elsif o.buyer_id = auth.uid() then v_role := 'buyer';
  else raise exception 'not allowed'; end if;

  if not (
    (o.status = 'paid' and p_to = 'accepted' and v_role in ('seller', 'admin')) or
    (o.status = 'accepted' and p_to = 'in_delivery' and o.delivery_type <> 'pickup' and v_role in ('seller', 'admin')) or
    (o.status = 'accepted' and p_to = 'ready_for_pickup' and o.delivery_type = 'pickup' and v_role in ('seller', 'admin')) or
    (o.status in ('in_delivery', 'ready_for_pickup') and p_to = 'completed') or
    (o.status in ('paid', 'accepted', 'in_delivery', 'ready_for_pickup') and p_to = 'disputed')
  ) then
    raise exception 'transition % -> % not allowed', o.status, p_to;
  end if;

  update public.orders set status = p_to, completed_at = case when p_to = 'completed' then now() end where id = o.id;
  perform public.log_order_status(o.id, o.status, p_to, v_role, p_reason);

  if p_to = 'completed' then
    if o.payment_mode = 'platform' then
      insert into public.seller_payouts(seller_id, order_id, amount_minor, currency)
      values (o.seller_id, o.id, o.total_minor - o.commission_minor, o.currency)
      on conflict (order_id) do nothing;
    end if;
    perform public.accrue_referral_points(o.id);
  end if;
end;
$$;

create or replace function public.cancel_order(p_order uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_role text;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'order not found'; end if;
  if public.is_admin(array['operator']) then v_role := 'admin';
  elsif o.buyer_id = auth.uid() then v_role := 'buyer';
  elsif o.seller_id = public.my_seller_id() then v_role := 'seller';
  else raise exception 'not allowed'; end if;
  -- after payment only an admin can cancel, through a refund
  if o.status not in ('created', 'awaiting_confirmation') then raise exception 'use refund for paid orders'; end if;
  if v_role = 'buyer' and o.status <> 'created' then raise exception 'payment already sent, contact support'; end if;

  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason, reserved_until = null where id = o.id;
  update public.payments set status = 'rejected', admin_note = coalesce(p_reason, 'cancelled')
  where order_id = o.id and status in ('pending', 'claimed');
  perform public.log_order_status(o.id, o.status, 'cancelled', v_role, p_reason);
end;
$$;

create or replace function public.refund_order(p_order uuid, p_reason text, p_restock boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  pl record;
begin
  if not public.is_admin(array['finance', 'operator']) then raise exception 'not allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status not in ('paid', 'accepted', 'in_delivery', 'ready_for_pickup', 'completed', 'disputed') then
    raise exception 'order is not paid';
  end if;
  update public.orders set status = 'refunded', cancelled_at = now(), cancel_reason = p_reason where id = o.id;
  update public.payments set status = 'refunded', refunded_at = now(), admin_note = p_reason
  where order_id = o.id and status = 'confirmed';
  update public.seller_payouts set status = 'cancelled', note = p_reason where order_id = o.id and status = 'owed';
  if p_restock then
    update public.listings set quantity = quantity + 1,
      status = case when status = 'sold' then 'active' else status end
    where id = o.listing_id;
  end if;
  -- reverse referral points of this order
  for pl in select * from public.points_ledger where order_id = o.id and source = 'referral' loop
    insert into public.points_ledger(user_id, amount, source, order_id, reverses_id, reason, created_by)
    values (pl.user_id, -pl.amount, 'reversal', o.id, pl.id, 'Возврат заказа ' || o.number, auth.uid())
    on conflict do nothing;
  end loop;
  perform public.log_order_status(o.id, o.status, 'refunded', 'admin', p_reason);
  perform public.audit('refund_order', 'order', o.id::text, jsonb_build_object('reason', p_reason, 'restock', p_restock));
end;
$$;

-- Delivery data for the seller (or admin) of a paid, open order. Each read is audited.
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
-- Tasks and points administration
-- ---------------------------------------------------------------------------
create or replace function public.review_task_submission(p_submission uuid, p_approve boolean, p_reward int default null, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.task_submissions;
  t public.tasks;
  v_reward int;
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  select * into s from public.task_submissions where id = p_submission for update;
  if s.status <> 'pending' then raise exception 'already reviewed'; end if;
  select * into t from public.tasks where id = s.task_id;
  if p_approve then
    if not public.setting_bool('mechanics.tasks_enabled', true) then raise exception 'tasks are disabled'; end if;
    v_reward := coalesce(p_reward, t.reward_min);
    if v_reward < t.reward_min or v_reward > t.reward_max then raise exception 'reward outside task range'; end if;
    update public.task_submissions set status = 'approved', reward = v_reward, reviewed_by = auth.uid(), reviewed_at = now() where id = s.id;
    insert into public.points_ledger(user_id, amount, source, task_submission_id, reason, created_by)
    values (s.user_id, v_reward, 'task', s.id, 'Задание: ' || t.title, auth.uid());
  else
    update public.task_submissions set status = 'rejected', reject_reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = s.id;
  end if;
  perform public.audit(case when p_approve then 'approve_task' else 'reject_task' end, 'task_submission', s.id::text,
                       jsonb_build_object('reward', v_reward, 'reason', p_reason));
end;
$$;

create or replace function public.adjust_points(p_user uuid, p_amount int, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['finance']) then raise exception 'not allowed'; end if;
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'reason required'; end if;
  insert into public.points_ledger(user_id, amount, source, reason, created_by)
  values (p_user, p_amount, 'adjustment', p_reason, auth.uid());
  perform public.audit('adjust_points', 'user', p_user::text, jsonb_build_object('amount', p_amount, 'reason', p_reason));
end;
$$;

create or replace function public.reverse_points(p_entry bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.points_ledger;
begin
  if not public.is_admin(array['finance']) then raise exception 'not allowed'; end if;
  select * into e from public.points_ledger where id = p_entry;
  if e.id is null or e.source = 'reversal' then raise exception 'cannot reverse'; end if;
  insert into public.points_ledger(user_id, amount, source, order_id, reverses_id, reason, created_by)
  values (e.user_id, -e.amount, 'reversal', e.order_id, e.id, p_reason, auth.uid());
  perform public.audit('reverse_points', 'points_ledger', e.id::text, jsonb_build_object('reason', p_reason));
end;
$$;

create or replace function public.set_setting(p_key text, p_value jsonb, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['finance']) then raise exception 'not allowed'; end if;
  insert into public.settings(key, value, changed_by, comment) values (p_key, p_value, auth.uid(), p_comment);
  perform public.audit('set_setting', 'setting', p_key, jsonb_build_object('value', p_value, 'comment', p_comment));
end;
$$;

create or replace function public.moderate_listing(p_listing uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  update public.listings
  set status = case when p_approve then 'active' else 'rejected' end,
      rejection_reason = case when p_approve then null else p_reason end,
      published_at = case when p_approve then coalesce(published_at, now()) else published_at end
  where id = p_listing;
  perform public.audit(case when p_approve then 'approve_listing' else 'reject_listing' end, 'listing', p_listing::text,
                       jsonb_build_object('reason', p_reason));
end;
$$;

create or replace function public.mark_payout_paid(p_payout uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['finance']) then raise exception 'not allowed'; end if;
  update public.seller_payouts set status = 'paid', paid_at = now(), paid_by = auth.uid(), note = p_note
  where id = p_payout and status = 'owed';
  if not found then raise exception 'payout not found'; end if;
  perform public.audit('mark_payout_paid', 'seller_payout', p_payout::text, jsonb_build_object('note', p_note));
end;
$$;

-- Internal helpers are not callable from clients.
revoke execute on function public.expire_stale_orders() from public, anon, authenticated;
revoke execute on function public.accrue_referral_points(uuid) from public, anon, authenticated;
revoke execute on function public.log_order_status(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.pick_payment_account(bigint) from public, anon, authenticated;
revoke execute on function public.setting_row_id(text) from public, anon, authenticated;
