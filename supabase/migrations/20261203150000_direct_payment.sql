-- Direct payment to the shop (owner decision 2026-12-03): the buyer pays the seller by the seller's
-- own QR / requisites, attaches a receipt, and the seller confirms. Flava earns only from seller plans.
--
-- Privacy: requisites (holder name, card/phone number, QR) live in a separate table, not in the
-- publicly readable `sellers`. A buyer sees them only through get_order_payment for their own
-- order, and the QR image only while that order awaits payment. Receipts are private: the buyer,
-- the seller of that order and admins.

-- ---------------------------------------------------------------------------
-- Seller payment details
-- ---------------------------------------------------------------------------
create table if not exists public.seller_payment_details (
  seller_id uuid primary key references public.sellers(id) on delete cascade,
  qr_image_path text check (qr_image_path is null or length(qr_image_path) <= 300),
  bank text check (bank is null or length(bank) <= 80),
  holder_name text check (holder_name is null or length(holder_name) <= 80),
  account text check (account is null or length(account) <= 80),   -- card or phone number for transfer
  note text check (note is null or length(note) <= 300),
  updated_at timestamptz not null default now(),
  -- a QR image path must sit in the owner's folder of the seller-qr bucket (checked by trigger below)
  constraint seller_payment_details_something check (qr_image_path is not null or account is not null)
);

alter table public.seller_payment_details enable row level security;

drop policy if exists "seller reads own payment details" on public.seller_payment_details;
create policy "seller reads own payment details" on public.seller_payment_details for select
  using (seller_id = public.my_seller_id() or public.is_admin());
drop policy if exists "seller adds own payment details" on public.seller_payment_details;
create policy "seller adds own payment details" on public.seller_payment_details for insert
  with check (seller_id = public.my_seller_id());
drop policy if exists "seller edits own payment details" on public.seller_payment_details;
create policy "seller edits own payment details" on public.seller_payment_details for update
  using (seller_id = public.my_seller_id()) with check (seller_id = public.my_seller_id());

-- QR path must be in the seller owner's own folder: '<user_id>/...'.
create or replace function public.guard_seller_payment_details()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
begin
  select user_id into v_owner from public.sellers where id = new.seller_id;
  if new.qr_image_path is not null and split_part(new.qr_image_path, '/', 1) is distinct from v_owner::text then
    raise exception 'invalid qr path';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists seller_payment_details_guard on public.seller_payment_details;
create trigger seller_payment_details_guard before insert or update on public.seller_payment_details
for each row execute function public.guard_seller_payment_details();
revoke execute on function public.guard_seller_payment_details() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Receipts on payments; sellers read payments of their direct orders
-- ---------------------------------------------------------------------------
alter table public.payments add column if not exists receipt_path text;

drop policy if exists "seller reads direct payments" on public.payments;
create policy "seller reads direct payments" on public.payments for select
  using (exists (select 1 from public.orders o where o.id = order_id
                 and o.payment_mode = 'direct' and o.seller_id = public.my_seller_id()));

-- ---------------------------------------------------------------------------
-- Storage: private buckets for seller QR codes and payment receipts
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('seller-qr', 'seller-qr', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-receipts', 'payment-receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Buyer may see a seller QR only while their own direct order awaits payment.
create or replace function public.can_view_seller_qr(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.seller_payment_details d
    join public.orders o on o.seller_id = d.seller_id
    where d.qr_image_path = p_name
      and o.buyer_id = auth.uid()
      and o.payment_mode = 'direct'
      and o.status in ('created', 'awaiting_confirmation')
  );
$$;

-- Seller of the order may see the receipt attached to it.
create or replace function public.can_view_receipt(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.payments p
    join public.orders o on o.id = p.order_id
    where p.receipt_path = p_name
      and o.seller_id = public.my_seller_id()
  );
$$;
revoke execute on function public.can_view_seller_qr(text) from public, anon;
revoke execute on function public.can_view_receipt(text) from public, anon;
grant execute on function public.can_view_seller_qr(text) to authenticated;
grant execute on function public.can_view_receipt(text) to authenticated;

drop policy if exists "seller qr: own upload" on storage.objects;
create policy "seller qr: own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'seller-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "seller qr: own update" on storage.objects;
create policy "seller qr: own update" on storage.objects for update to authenticated
  using (bucket_id = 'seller-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "seller qr: own delete" on storage.objects;
create policy "seller qr: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'seller-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "seller qr: read" on storage.objects;
create policy "seller qr: read" on storage.objects for select to authenticated
  using (bucket_id = 'seller-qr' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_view_seller_qr(name)
    or public.is_admin()));

drop policy if exists "receipts: own upload" on storage.objects;
create policy "receipts: own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "receipts: read" on storage.objects;
create policy "receipts: read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_view_receipt(name)
    or public.is_admin()));

-- ---------------------------------------------------------------------------
-- create_order: in direct mode the seller must have payment details
-- (body identical to 20261130120300_rpc.sql except the marked check)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- get_order_payment: platform account or the seller's own details (return type changes)
-- ---------------------------------------------------------------------------
drop function if exists public.get_order_payment(uuid);
create function public.get_order_payment(p_order uuid)
returns table (amount_minor bigint, currency text, qr_image_path text, bank text, holder_name text,
               payment_status text, reference text, payment_mode text,
               account text, note text, seller_name text, receipt_path text)
language sql stable security definer set search_path = public as $$
  select p.amount_minor, p.currency,
         case when o.payment_mode = 'direct' then case when o.status in ('created', 'awaiting_confirmation') then d.qr_image_path end else a.qr_image_path end,
         case when o.payment_mode = 'direct' then case when o.status in ('created', 'awaiting_confirmation') then d.bank end else a.bank end,
         case when o.payment_mode = 'direct' then case when o.status in ('created', 'awaiting_confirmation') then d.holder_name end else a.holder_name end,
         p.status,
         'Flava ' || o.number::text,
         o.payment_mode,
         case when o.payment_mode = 'direct' and o.status in ('created', 'awaiting_confirmation') then d.account end,
         case when o.payment_mode = 'direct' and o.status in ('created', 'awaiting_confirmation') then d.note end,
         s.name,
         p.receipt_path
  from public.orders o
  join public.payments p on p.order_id = o.id
  join public.sellers s on s.id = o.seller_id
  left join public.payment_accounts a on a.id = p.payment_account_id
  left join public.seller_payment_details d on d.seller_id = o.seller_id
  where o.id = p_order and o.buyer_id = auth.uid()
  order by p.created_at desc limit 1;
$$;
revoke execute on function public.get_order_payment(uuid) from public, anon;
grant execute on function public.get_order_payment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- claim_payment: optional receipt (the app requires it in direct mode)
-- ---------------------------------------------------------------------------
drop function if exists public.claim_payment(uuid);
create function public.claim_payment(p_order uuid, p_receipt_path text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order and buyer_id = auth.uid() for update;
  if o.id is null then raise exception 'order not found'; end if;
  if o.status <> 'created' or o.reserved_until < now() then raise exception 'order is not awaiting payment'; end if;
  -- receipt stays optional on the server so older app builds can still claim; the new app requires it
  if p_receipt_path is not null then
    if split_part(p_receipt_path, '/', 1) is distinct from auth.uid()::text
       or not exists (select 1 from storage.objects where bucket_id = 'payment-receipts' and name = p_receipt_path)
       or exists (select 1 from public.payments where receipt_path = p_receipt_path) then
      raise exception 'invalid receipt path';
    end if;
  end if;
  update public.orders set status = 'awaiting_confirmation', reserved_until = null where id = o.id;
  update public.payments set status = 'claimed', claimed_at = now(), receipt_path = left(p_receipt_path, 300)
  where order_id = o.id and status = 'pending';
  perform public.log_order_status(o.id, o.status, 'awaiting_confirmation', 'buyer');
end;
$$;
revoke execute on function public.claim_payment(uuid, text) from public, anon;
grant execute on function public.claim_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- reject_payment: the seller of a direct order may also say the money did not arrive
-- ---------------------------------------------------------------------------
create or replace function public.reject_payment(p_order uuid, p_note text)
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
  if o.status <> 'awaiting_confirmation' then raise exception 'order is not awaiting confirmation'; end if;
  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_note, 'Оплата не найдена') where id = o.id;
  update public.payments set status = 'rejected', admin_note = p_note where order_id = o.id and status = 'claimed';
  perform public.log_order_status(o.id, o.status, 'cancelled', v_role, p_note);
  if v_role = 'admin' then
    perform public.audit('reject_payment', 'order', o.id::text, jsonb_build_object('note', p_note));
  end if;
end;
$$;

-- Switching new orders to direct payment is a separate step (see docs/ops.md, «Оплата напрямую»):
-- run it after shops have added their QR, otherwise create_order refuses orders for shops without one.
