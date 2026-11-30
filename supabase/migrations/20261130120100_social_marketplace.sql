-- Social graph (connections, permissions, blocks, share links) and marketplace (sellers, listings).

-- ---------------------------------------------------------------------------
-- Connections: consent-based, extensible kinds, granular one-way permissions
-- ---------------------------------------------------------------------------
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'gift',          -- open vocabulary: no hard-coded relationship levels
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
create unique index connections_pair_uidx on public.connections
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id))
  where status in ('pending', 'active');

-- grantor lets the other side of the connection see/use one scope of their data.
create table public.connection_permissions (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.connections(id) on delete cascade,
  grantor_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null,                         -- 'preferences' | 'favorites' | 'deliver_to_address' | future scopes
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index connection_permissions_active_uidx
  on public.connection_permissions(connection_id, grantor_id, scope) where revoked_at is null;

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Does `viewer` hold an active permission `perm_scope` granted by `owner`?
create or replace function public.has_permission(owner uuid, viewer uuid, perm_scope text)
returns boolean language sql stable security definer set search_path = public as $$
  select owner = viewer or exists (
    select 1
    from public.connections c
    join public.connection_permissions p on p.connection_id = c.id
    where c.status = 'active'
      and p.revoked_at is null
      and p.grantor_id = owner
      and p.scope = perm_scope
      and ((c.requester_id = owner and c.addressee_id = viewer)
        or (c.addressee_id = owner and c.requester_id = viewer))
  ) and not public.is_blocked_between(owner, viewer);
$$;

-- Share links never carry private data, only a short code.
create table public.share_links (
  code text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('listing', 'favorites', 'profile')),
  target_id uuid,
  created_at timestamptz not null default now()
);
create index share_links_owner_idx on public.share_links(owner_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,                          -- 'privacy_policy' | 'terms' | 'receive_gifts' | ...
  version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_type text not null check (target_type in ('user', 'seller', 'listing', 'order')),
  target_id uuid not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Marketplace
-- ---------------------------------------------------------------------------
create table public.sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  type text not null default 'private' check (type in ('shop', 'private')),
  name text not null,
  district_id uuid references public.districts(id),
  city_id text not null default 'bishkek' references public.cities(id),
  contact_whatsapp text,
  contact_telegram text,
  status text not null default 'active' check (status in ('active', 'blocked')),
  commission_category text not null default 'private',  -- maps to settings 'commission.<category>'
  created_at timestamptz not null default now()
);

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id) on delete cascade,
  title text not null,
  description text,
  composition text,
  price_minor bigint not null check (price_minor > 0),
  old_price_minor bigint check (old_price_minor is null or old_price_minor > 0),
  currency text not null default 'KGS',
  quantity int not null default 1 check (quantity >= 0),
  condition text check (condition in ('new', 'excellent', 'good')),
  received_at date,
  city_id text not null default 'bishkek' references public.cities(id),
  district_id uuid references public.districts(id),
  pickup_available boolean not null default true,
  delivery_available boolean not null default false,
  delivery_price_minor bigint not null default 0 check (delivery_price_minor >= 0),
  status text not null default 'pending_review'
    check (status in ('draft', 'pending_review', 'active', 'sold', 'hidden', 'rejected')),
  rejection_reason text,
  reserved_until timestamptz,                  -- soft reservation while an order awaits payment
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index listings_feed_idx on public.listings(city_id, status, published_at desc);
create index listings_seller_idx on public.listings(seller_id);

create trigger listings_touch before update on public.listings
for each row execute function public.touch_updated_at();

create table public.listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  storage_path text not null,
  position int not null default 0
);
create index listing_photos_listing_idx on public.listing_photos(listing_id, position);

create table public.listing_tags (
  listing_id uuid not null references public.listings(id) on delete cascade,
  taxonomy_id uuid not null references public.taxonomy(id) on delete cascade,
  primary key (listing_id, taxonomy_id)
);

create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table public.swipes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  direction text not null check (direction in ('left', 'up', 'right')),
  feed_source text not null check (feed_source in ('general', 'personal', 'recipient')),
  recipient_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index swipes_user_idx on public.swipes(user_id, created_at desc);

-- Seller and listing fields a seller may not change themselves.
create or replace function public.guard_listing_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then
    -- sellers cannot self-approve, un-reject or touch reservations
    if new.status = 'active' and old.status not in ('active', 'hidden') then
      new.status := 'pending_review';
    end if;
    if old.status = 'rejected' and new.status <> 'rejected' then
      new.status := 'pending_review';
    end if;
    if new.status = 'sold' and old.status <> 'sold' then
      new.status := old.status;
    end if;
    new.reserved_until := old.reserved_until;
    new.rejection_reason := old.rejection_reason;
    new.seller_id := old.seller_id;
  end if;
  return new;
end;
$$;
create trigger listings_guard before update on public.listings
for each row execute function public.guard_listing_update();

create or replace function public.guard_seller_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin(array['operator']) then
    new.status := old.status;
    new.commission_category := old.commission_category;
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;
create trigger sellers_guard before update on public.sellers
for each row execute function public.guard_seller_update();

create or replace function public.my_seller_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.sellers where user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.connections enable row level security;
alter table public.connection_permissions enable row level security;
alter table public.user_blocks enable row level security;
alter table public.share_links enable row level security;
alter table public.consents enable row level security;
alter table public.reports enable row level security;
alter table public.sellers enable row level security;
alter table public.listings enable row level security;
alter table public.listing_photos enable row level security;
alter table public.listing_tags enable row level security;
alter table public.favorites enable row level security;
alter table public.swipes enable row level security;

-- Connections are created/answered through RPCs; parties can read their own.
create policy "parties read connections" on public.connections for select
  using (auth.uid() in (requester_id, addressee_id) or public.is_admin());
create policy "parties read permissions" on public.connection_permissions for select
  using (exists (select 1 from public.connections c where c.id = connection_id
                 and auth.uid() in (c.requester_id, c.addressee_id)) or public.is_admin());

create policy "own blocks" on public.user_blocks for all
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy "share links readable" on public.share_links for select using (true);
create policy "own share links" on public.share_links for insert with check (owner_id = auth.uid());

create policy "own consents" on public.consents for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "file reports" on public.reports for insert with check (reporter_id = auth.uid());
create policy "own reports read" on public.reports for select using (reporter_id = auth.uid() or public.is_admin());
create policy "admins handle reports" on public.reports for update using (public.is_admin(array['operator']));

create policy "sellers readable" on public.sellers for select using (status = 'active' or user_id = auth.uid() or public.is_admin());
create policy "become seller" on public.sellers for insert with check (user_id = auth.uid());
create policy "edit own seller" on public.sellers for update using (user_id = auth.uid() or public.is_admin(array['operator']));

create policy "listings readable" on public.listings for select
  using (status in ('active', 'sold') or seller_id = public.my_seller_id() or public.is_admin());
create policy "create own listing" on public.listings for insert
  with check (seller_id = public.my_seller_id() and status in ('draft', 'pending_review'));
create policy "edit own listing" on public.listings for update
  using (seller_id = public.my_seller_id() or public.is_admin(array['operator']));

create policy "photos readable" on public.listing_photos for select using (
  exists (select 1 from public.listings l where l.id = listing_id));
create policy "own photos write" on public.listing_photos for all
  using (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = public.my_seller_id()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = public.my_seller_id()));

create policy "tags readable" on public.listing_tags for select using (true);
create policy "own tags write" on public.listing_tags for all
  using (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = public.my_seller_id()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = public.my_seller_id()));

-- Favorites: own, or of someone who granted 'favorites' to you.
create policy "favorites read" on public.favorites for select
  using (user_id = auth.uid() or public.has_permission(user_id, auth.uid(), 'favorites') or public.is_admin());
create policy "own favorites write" on public.favorites for insert with check (user_id = auth.uid());
create policy "own favorites delete" on public.favorites for delete using (user_id = auth.uid());

create policy "own swipes" on public.swipes for insert with check (user_id = auth.uid());
create policy "own swipes read" on public.swipes for select using (user_id = auth.uid() or public.is_admin());

-- Preferences of a connection who granted 'preferences'.
create policy "granted preferences read" on public.user_preferences for select
  using (public.has_permission(user_id, auth.uid(), 'preferences'));
