-- Заявки на скрытый адрес: подарок по вишлисту у магазина без реквизитов (заказ оформляется в чате, в orders его нет).
-- Покупатель получает только номер заявки. Адрес и телефон видит админ (owner/operator), каждый просмотр пишется в журнал.
-- Адрес здесь не копируется: хранится ссылка, удалённый адрес или аккаунт больше не показывается.

create table public.address_requests (
  id bigint generated always as identity (start with 101) primary key,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  address_id uuid not null references public.addresses(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  seller_id uuid not null references public.sellers(id) on delete cascade,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index address_requests_buyer_idx on public.address_requests(buyer_id, created_at desc);
create index address_requests_open_idx on public.address_requests(created_at desc) where done_at is null;

-- Без политик: таблица доступна только через функции ниже.
alter table public.address_requests enable row level security;
revoke all on public.address_requests from public, anon, authenticated;
revoke all on sequence public.address_requests_id_seq from public, anon, authenticated;

-- Покупатель: создать заявку, в ответ только номер. Повтор по тому же букету за сутки возвращает прежний номер.
create or replace function public.create_address_request(p_listing uuid, p_wishlist_code text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  l public.listings;
  s public.sellers;
  r record;
  v_id bigint;
begin
  if v_me is null then raise exception 'auth required'; end if;
  -- одна заявка за раз на покупателя: иначе параллельные вызовы обходят лимит и дают дубли
  perform 1 from public.profiles where id = v_me and status = 'active' for update;
  if not found then raise exception 'account blocked'; end if;

  select * into l from public.listings where id = p_listing;
  if l.id is null or l.status <> 'active' then raise exception 'listing not available'; end if;
  if not l.delivery_available then raise exception 'delivery not available'; end if;
  -- как в create_order; без проверки «свой букет» владелец магазина получил бы чужой адрес как магазин
  select * into s from public.sellers where id = l.seller_id;
  if s.id is null or s.status <> 'active' then raise exception 'seller not available'; end if;
  if s.user_id = v_me then raise exception 'cannot buy your own listing'; end if;

  select * into r from public._resolve_wishlist(p_wishlist_code);
  if r.owner is null then raise exception 'wishlist not found'; end if;
  if r.owner = v_me then raise exception 'own wishlist'; end if;
  if public.is_blocked_between(r.owner, v_me) then raise exception 'recipient does not accept deliveries from you'; end if;
  if not exists (select 1 from public.addresses a where a.id = r.address_id and a.deleted_at is null) then
    raise exception 'wishlist has no address';
  end if;

  select q.id into v_id from public.address_requests q
  where q.buyer_id = v_me and q.listing_id = l.id and q.address_id = r.address_id
    and q.done_at is null and q.created_at > now() - interval '1 day'
  order by q.created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  if (select count(*) from public.address_requests q where q.buyer_id = v_me and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many requests';
  end if;

  insert into public.address_requests(buyer_id, recipient_id, address_id, listing_id, seller_id)
  values (v_me, r.owner, r.address_id, l.id, l.seller_id)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_address_request(uuid, text) from public, anon;
grant execute on function public.create_address_request(uuid, text) to authenticated;

-- Админ: последние заявки, без адресов.
create or replace function public.admin_address_requests()
returns table (id bigint, created_at timestamptz, done_at timestamptz, listing_title text, shop_name text,
               shop_whatsapp text, shop_telegram text, buyer_name text, recipient_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  return query
  select q.id, q.created_at, q.done_at, l.title, s.name, s.contact_whatsapp, s.contact_telegram, b.display_name, p.display_name
  from public.address_requests q
  join public.listings l on l.id = q.listing_id
  join public.sellers s on s.id = q.seller_id
  join public.profiles b on b.id = q.buyer_id
  join public.profiles p on p.id = q.recipient_id
  order by (q.done_at is null) desc, q.created_at desc
  limit 100;
end;
$$;
revoke all on function public.admin_address_requests() from public, anon;
grant execute on function public.admin_address_requests() to authenticated;

-- Админ: открыть адрес одной заявки (с записью в журнал). Не возвращается, если адрес удалён или отвязан
-- от вишлиста, получатель заблокировал покупателя или заявке больше 30 дней.
create or replace function public.admin_reveal_address(p_id bigint)
returns table (recipient_name text, phone text, address_line text, address_comment text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  perform public.audit('view_address_request', 'address_request', p_id::text,
    (select jsonb_build_object('recipient_id', q.recipient_id, 'seller_id', q.seller_id) from public.address_requests q where q.id = p_id));
  return query
  select coalesce(nullif(c.recipient_name, ''), p.display_name), c.phone, a.address_line, a.comment
  from public.address_requests q
  join public.profiles p on p.id = q.recipient_id
  join public.addresses a on a.id = q.address_id and a.user_id = q.recipient_id and a.deleted_at is null
  left join public.private_contacts c on c.user_id = q.recipient_id
  where q.id = p_id
    and q.created_at > now() - interval '30 days'
    and not public.is_blocked_between(q.recipient_id, q.buyer_id)
    and exists (select 1 from public.wishlists w where w.user_id = q.recipient_id and w.address_id = q.address_id);
end;
$$;
revoke all on function public.admin_reveal_address(bigint) from public, anon;
grant execute on function public.admin_reveal_address(bigint) to authenticated;

-- Админ: отметить заявку обработанной или вернуть.
create or replace function public.admin_close_address_request(p_id bigint, p_done boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'not allowed'; end if;
  update public.address_requests set done_at = case when p_done then now() end where id = p_id;
end;
$$;
revoke all on function public.admin_close_address_request(bigint, boolean) from public, anon;
grant execute on function public.admin_close_address_request(bigint, boolean) to authenticated;
