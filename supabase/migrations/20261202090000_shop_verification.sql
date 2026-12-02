-- Shop registration and the verified badge ("галочка").
-- A seller fills in a shop profile and sends a verification request; an admin checks it
-- (registration number, Instagram, phone call) and grants the badge. The badge is shown on the
-- shop page and on every bouquet of that shop. Only admins can set or remove it.

-- ---------------------------------------------------------------------------
-- Shop profile fields on sellers
-- ---------------------------------------------------------------------------
alter table public.sellers add column if not exists description text check (description is null or length(description) <= 500);
alter table public.sellers add column if not exists address text check (address is null or length(address) <= 200);
alter table public.sellers add column if not exists instagram text check (instagram is null or length(instagram) <= 60);
alter table public.sellers add column if not exists verified_at timestamptz;
alter table public.sellers add column if not exists verified_by uuid references public.profiles(id);

-- Sellers cannot verify themselves; renaming a verified shop or turning it into a private seller
-- removes the badge, so a checked name cannot be swapped for another one.
create or replace function public.guard_seller_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then
    new.status := old.status;
    new.commission_category := old.commission_category;
    new.user_id := old.user_id;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    if old.verified_at is not null and (new.name is distinct from old.name or new.type is distinct from old.type) then
      new.verified_at := null;
      new.verified_by := null;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_seller_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end;
$$;
drop trigger if exists sellers_guard_insert on public.sellers;
create trigger sellers_guard_insert before insert on public.sellers
for each row execute function public.guard_seller_insert();

-- ---------------------------------------------------------------------------
-- Verification requests
-- ---------------------------------------------------------------------------
create table if not exists public.shop_verification_requests (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id) on delete cascade,
  shop_name text not null check (length(shop_name) between 2 and 60),
  legal_name text,                         -- ИП / ОсОО as registered
  registration_number text,                -- ИНН
  address text not null check (length(address) between 3 and 200),
  phone text not null check (length(phone) between 5 and 30),
  instagram text,
  comment text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists shop_verification_requests_status_idx on public.shop_verification_requests(status, created_at);
create unique index if not exists shop_verification_requests_one_pending
  on public.shop_verification_requests(seller_id) where status = 'pending';

alter table public.shop_verification_requests enable row level security;
-- Reads only; all writes go through the functions below.
drop policy if exists "own or admin read verification" on public.shop_verification_requests;
create policy "own or admin read verification" on public.shop_verification_requests for select
  using (seller_id = public.my_seller_id() or public.is_admin());

-- Seller: send (or resend) a request. The shop profile fields are saved right away; the badge
-- comes only after an admin approves.
create or replace function public.request_shop_verification(
  p_shop_name text,
  p_legal_name text,
  p_registration_number text,
  p_address text,
  p_phone text,
  p_instagram text,
  p_comment text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.my_seller_id();
  v_id uuid;
begin
  if v_seller is null then raise exception 'seller required'; end if;
  if exists (select 1 from public.sellers where id = v_seller and verified_at is not null) then
    raise exception 'already verified';
  end if;
  if exists (select 1 from public.shop_verification_requests where seller_id = v_seller and status = 'pending') then
    raise exception 'request already pending';
  end if;

  insert into public.shop_verification_requests
    (seller_id, shop_name, legal_name, registration_number, address, phone, instagram, comment)
  values (v_seller, btrim(p_shop_name), nullif(btrim(p_legal_name), ''), nullif(btrim(p_registration_number), ''),
          btrim(p_address), btrim(p_phone), nullif(btrim(p_instagram), ''), nullif(btrim(p_comment), ''))
  returning id into v_id;

  update public.sellers
     set type = 'shop', name = btrim(p_shop_name), address = btrim(p_address),
         instagram = coalesce(nullif(btrim(p_instagram), ''), instagram)
   where id = v_seller;
  return v_id;
end;
$$;

-- Seller: current badge state for the "Мои букеты" screen.
create or replace function public.my_shop_verification()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'verified_at', s.verified_at,
    'request', (select to_jsonb(r) - 'reviewed_by' from public.shop_verification_requests r
                where r.seller_id = s.id and r.status <> 'cancelled'
                order by r.created_at desc limit 1))
  from public.sellers s where s.id = public.my_seller_id();
$$;

-- Admin: queue and history.
create or replace function public.admin_shop_verifications(p_filter text default 'pending')
returns table (id uuid, seller_id uuid, seller_name text, seller_type text, seller_verified_at timestamptz,
               shop_name text, legal_name text, registration_number text, address text, phone text,
               instagram text, comment text, status text, rejection_reason text,
               reviewed_at timestamptz, created_at timestamptz, listings_active bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'forbidden'; end if;
  return query
  select r.id, r.seller_id, s.name, s.type, s.verified_at,
         r.shop_name, r.legal_name, r.registration_number, r.address, r.phone,
         r.instagram, r.comment, r.status, r.rejection_reason, r.reviewed_at, r.created_at,
         (select count(*) from public.listings l where l.seller_id = s.id and l.status = 'active')
  from public.shop_verification_requests r
  join public.sellers s on s.id = r.seller_id
  where case p_filter
          when 'pending' then r.status = 'pending'
          when 'verified' then r.status = 'approved' and s.verified_at is not null
          else r.status <> 'cancelled'
        end
  order by case when r.status = 'pending' then r.created_at end asc nulls last, r.created_at desc
  limit 200;
end;
$$;

create or replace function public.approve_shop_verification(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.shop_verification_requests;
begin
  if not public.is_admin(array['operator']) then raise exception 'forbidden'; end if;
  select * into r from public.shop_verification_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'request not pending'; end if;
  update public.shop_verification_requests
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_request;
  update public.sellers
     set type = 'shop', name = r.shop_name, address = r.address,
         instagram = coalesce(r.instagram, instagram),
         verified_at = now(), verified_by = auth.uid()
   where id = r.seller_id;
end;
$$;

create or replace function public.reject_shop_verification(p_request uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'forbidden'; end if;
  update public.shop_verification_requests
     set status = 'rejected', rejection_reason = coalesce(nullif(btrim(p_reason), ''), 'Не удалось подтвердить магазин'),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_request and status = 'pending';
  if not found then raise exception 'request not pending'; end if;
end;
$$;

-- Admin: take the badge away (complaints, closed shop).
create or replace function public.revoke_shop_verification(p_seller uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then raise exception 'forbidden'; end if;
  update public.sellers set verified_at = null, verified_by = null where id = p_seller;
end;
$$;

revoke all on function public.request_shop_verification(text, text, text, text, text, text, text) from public, anon;
revoke all on function public.my_shop_verification() from public, anon;
revoke all on function public.admin_shop_verifications(text) from public, anon;
revoke all on function public.approve_shop_verification(uuid) from public, anon;
revoke all on function public.reject_shop_verification(uuid, text) from public, anon;
revoke all on function public.revoke_shop_verification(uuid) from public, anon;
grant execute on function public.request_shop_verification(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.my_shop_verification() to authenticated;
grant execute on function public.admin_shop_verifications(text) to authenticated;
grant execute on function public.approve_shop_verification(uuid) to authenticated;
grant execute on function public.reject_shop_verification(uuid, text) to authenticated;
grant execute on function public.revoke_shop_verification(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Cards: + seller_verified. Anonymous listings never show the badge (it would reveal the shop).
-- Dependent SQL functions (get_feed, get_listing, search_listings, my_favorites) are late-bound.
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
  district_name text, photos text[], video text, tags jsonb, published_at timestamptz,
  seller_verified boolean, is_anonymous boolean
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.title, l.description, l.composition,
         l.price_minor, l.old_price_minor, l.currency,
         l.condition, l.received_at,
         l.pickup_available, l.delivery_available, l.delivery_price_minor,
         l.status, public.listing_available_qty(l.id),
         s.id,
         case when l.is_anonymous and s.user_id is distinct from auth.uid() then 'Анонимный продавец' else s.name end,
         s.type, s.is_demo,
         d.name_ru,
         coalesce((select array_agg(p.storage_path order by p.position) from public.listing_photos p
                   where p.listing_id = l.id and p.kind = 'photo'), '{}'),
         (select p.storage_path from public.listing_photos p where p.listing_id = l.id and p.kind = 'video' limit 1),
         coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'slug', t.slug, 'name', t.name_ru) order by t.kind, t.sort)
                   from public.listing_tags lt join public.taxonomy t on t.id = lt.taxonomy_id
                   where lt.listing_id = l.id), '[]'::jsonb),
         l.published_at,
         s.verified_at is not null and not l.is_anonymous,
         l.is_anonymous
  from public.listings l
  join public.sellers s on s.id = l.seller_id
  left join public.districts d on d.id = coalesce(l.district_id, s.district_id)
  where l.id = any(p_ids);
$$;

-- ---------------------------------------------------------------------------
-- Public shop page: profile + its bouquets (anonymous listings are left out).
-- ---------------------------------------------------------------------------
create or replace function public.get_seller_page(p_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'type', s.type,
    'is_demo', s.is_demo,
    'verified', s.verified_at is not null,
    'verified_at', s.verified_at,
    'description', s.description,
    'address', s.address,
    'instagram', s.instagram,
    'district_name', d.name_ru,
    'created_at', s.created_at,
    'is_mine', s.user_id = auth.uid(),
    'listings', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.published_at desc nulls last)
      from public.listings l
      join lateral public.listing_cards(array[l.id]) c on true
      where l.seller_id = s.id and l.status = 'active' and not l.is_anonymous
    ), '[]'::jsonb))
  from public.sellers s
  left join public.districts d on d.id = s.district_id
  where s.id = p_id and s.status = 'active';
$$;
grant execute on function public.get_seller_page(uuid) to anon, authenticated;
