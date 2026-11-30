-- Reflora core: cities, profiles, private data, admins, settings, preferences taxonomy.
-- Money is stored in minor units (tyiyn) as bigint, always with a currency code.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Geography (future: more cities and countries)
-- ---------------------------------------------------------------------------
create table public.cities (
  id text primary key,                      -- 'bishkek'
  name_ru text not null,
  country_code text not null default 'KG',
  currency text not null default 'KGS',
  timezone text not null default 'Asia/Bishkek',
  is_active boolean not null default true
);

create table public.districts (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references public.cities(id),
  name_ru text not null,
  sort int not null default 0,
  unique (city_id, name_ru)
);

-- ---------------------------------------------------------------------------
-- Profiles. Roles are not exclusive: one person can buy, receive and sell.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_path text,
  gender text check (gender in ('female', 'male', 'other')),
  start_intent text check (start_intent in ('give', 'receive', 'sell')),
  city_id text not null default 'bishkek' references public.cities(id),
  referral_code text not null unique,
  onboarding_status text not null default 'pending'
    check (onboarding_status in ('pending', 'completed', 'skipped')),
  accept_gifts boolean not null default true,  -- consent to receive gifts from connections
  status text not null default 'active' check (status in ('active', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private data: readable only by the owner (and server-side functions).
create table public.private_contacts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  recipient_name text,
  phone text,
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Дом',
  address_line text not null,
  district_id uuid references public.districts(id),
  comment text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index addresses_user_idx on public.addresses(user_id) where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------
create table public.admin_users (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'operator', 'finance')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin(required_roles text[] default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = auth.uid()
      and (required_roles is null or a.role = any(required_roles) or a.role = 'owner')
  );
$$;

-- ---------------------------------------------------------------------------
-- Business settings: append-only, the latest row per key wins.
-- Commissions, referral %, limits and switches live here, never in code.
-- ---------------------------------------------------------------------------
create table public.settings (
  id bigint generated always as identity primary key,
  key text not null,
  value jsonb not null,
  valid_from timestamptz not null default now(),
  changed_by uuid references public.profiles(id),
  comment text
);
create index settings_key_idx on public.settings(key, valid_from desc);

create or replace view public.current_settings
with (security_invoker = true) as
select distinct on (key) id, key, value, valid_from, changed_by, comment
from public.settings
where valid_from <= now()
order by key, valid_from desc, id desc;

create or replace function public.get_setting(setting_key text)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select value from public.settings
  where key = setting_key and valid_from <= now()
  order by valid_from desc, id desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Preferences: taxonomy (flowers, colors, styles, formats) + per-user weights
-- ---------------------------------------------------------------------------
create table public.taxonomy (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('flower', 'color', 'style', 'format')),
  slug text not null,
  name_ru text not null,
  name_ky text,
  name_en text,
  sort int not null default 0,
  unique (kind, slug)
);

create table public.user_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  taxonomy_id uuid not null references public.taxonomy(id) on delete cascade,
  weight numeric(4, 3) not null default 0 check (weight between -1 and 1),
  source text not null default 'onboarding' check (source in ('onboarding', 'swipe', 'purchase', 'manual')),
  updated_at timestamptz not null default now(),
  primary key (user_id, taxonomy_id)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

create or replace function public.generate_referral_code()
returns text
language plpgsql volatile set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..7 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where referral_code = code);
  end loop;
  return code;
end;
$$;

-- New auth user -> profile with a personal referral code.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, referral_code)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    public.generate_referral_code()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Users may edit only these profile fields; status/referral code are server-owned.
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_admin() then
    new.referral_code := old.referral_code;
    new.status := old.status;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.cities enable row level security;
alter table public.districts enable row level security;
alter table public.profiles enable row level security;
alter table public.private_contacts enable row level security;
alter table public.addresses enable row level security;
alter table public.admin_users enable row level security;
alter table public.settings enable row level security;
alter table public.taxonomy enable row level security;
alter table public.user_preferences enable row level security;

create policy "cities readable" on public.cities for select using (true);
create policy "districts readable" on public.districts for select using (true);
create policy "taxonomy readable" on public.taxonomy for select using (true);
create policy "admins manage cities" on public.cities for all using (public.is_admin(array['operator'])) with check (public.is_admin(array['operator']));
create policy "admins manage districts" on public.districts for all using (public.is_admin(array['operator'])) with check (public.is_admin(array['operator']));
create policy "admins manage taxonomy" on public.taxonomy for all using (public.is_admin(array['operator'])) with check (public.is_admin(array['operator']));

-- Profiles: public card fields are exposed via public_profiles view; the table itself is owner/admin only.
create policy "own profile read" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "admin profile update" on public.profiles for update using (public.is_admin(array['operator'])) with check (public.is_admin(array['operator']));

create or replace view public.public_profiles
with (security_invoker = false) as
select id, display_name, avatar_path, city_id, created_at
from public.profiles
where status = 'active';
grant select on public.public_profiles to anon, authenticated;

create policy "own contacts" on public.private_contacts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own addresses" on public.addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "admins read admins" on public.admin_users for select using (public.is_admin());
create policy "owner manages admins" on public.admin_users for all using (public.is_admin(array['owner'])) with check (public.is_admin(array['owner']));

create policy "admins read settings" on public.settings for select using (public.is_admin());
create policy "admins add settings" on public.settings for insert with check (public.is_admin(array['owner', 'finance']));

create policy "own preferences" on public.user_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());
