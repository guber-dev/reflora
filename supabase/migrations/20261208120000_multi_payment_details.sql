-- Several payment details (QR codes of different banks) per shop; the buyer picks one before paying.
alter table public.seller_payment_details add column if not exists id uuid not null default gen_random_uuid();
alter table public.seller_payment_details add column if not exists position int not null default 0;
alter table public.seller_payment_details drop constraint if exists seller_payment_details_pkey;
alter table public.seller_payment_details add primary key (id);
create index if not exists seller_payment_details_seller_idx on public.seller_payment_details (seller_id, position);

drop policy if exists "seller deletes own payment details" on public.seller_payment_details;
create policy "seller deletes own payment details" on public.seller_payment_details for delete
  using (seller_id = public.my_seller_id());

-- at most 5 requisites per shop
create or replace function public.limit_seller_payment_details()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.seller_payment_details where seller_id = new.seller_id) >= 5 then
    raise exception 'too many payment details';
  end if;
  return new;
end $$;
drop trigger if exists seller_payment_details_limit on public.seller_payment_details;
create trigger seller_payment_details_limit before insert on public.seller_payment_details
for each row execute function public.limit_seller_payment_details();
revoke execute on function public.limit_seller_payment_details() from public, anon, authenticated;

-- all options for a buyer's own direct order that still awaits payment
create or replace function public.get_order_payment_options(p_order uuid)
returns table (id uuid, qr_image_path text, bank text, holder_name text, account text, note text)
language sql stable security definer set search_path = public as $$
  select d.id, d.qr_image_path, d.bank, d.holder_name, d.account, d.note
  from public.orders o
  join public.seller_payment_details d on d.seller_id = o.seller_id
  where o.id = p_order and o.buyer_id = auth.uid()
    and o.payment_mode = 'direct' and o.status in ('created', 'awaiting_confirmation')
  order by d.position, d.updated_at;
$$;
revoke execute on function public.get_order_payment_options(uuid) from public, anon;
grant execute on function public.get_order_payment_options(uuid) to authenticated;
