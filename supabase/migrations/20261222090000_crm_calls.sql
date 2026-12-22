-- «Обзвон» в админке: магазины, которым звоним, история звонков, точки на карте.
-- Видят и меняют только админы (owner/operator). С боевыми sellers не связано, кроме необязательной ссылки seller_id.

create table public.crm_shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  district text,
  address text,
  phone text,
  whatsapp text,
  telegram text,
  instagram text,
  instagram_followers integer,
  gis_url text,
  gis_rating numeric(2, 1),
  gis_reviews integer,
  hours text,
  categories text,
  price_min integer,
  price_median integer,
  kind text,
  source text,
  contact_person text,
  status text not null default 'new'
    check (status in ('new', 'no_answer', 'callback', 'visit_needed', 'visit_planned', 'registered', 'refused')),
  assignee text,
  next_step text,
  next_step_at date,
  last_contact_at timestamptz,
  notes text,
  lat double precision,
  lng double precision,
  seller_id uuid references public.sellers(id) on delete set null,
  dedupe_key text generated always as (lower(trim(name)) || '|' || lower(coalesce(trim(address), ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index crm_shops_dedupe_idx on public.crm_shops(dedupe_key);
create index crm_shops_status_idx on public.crm_shops(status, next_step_at);

create table public.crm_calls (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.crm_shops(id) on delete cascade,
  outcome text not null
    check (outcome in ('no_answer', 'callback', 'visit_needed', 'visit_planned', 'registered', 'refused', 'note')),
  note text,
  next_step_at date,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index crm_calls_shop_idx on public.crm_calls(shop_id, created_at desc);

-- Запись звонка сразу обновляет статус магазина, дату контакта и следующий шаг.
create or replace function public.crm_after_call()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.crm_shops
     set status = case when new.outcome = 'note' then status else new.outcome end,
         last_contact_at = new.created_at,
         next_step_at = coalesce(new.next_step_at, case when new.outcome in ('registered', 'refused') then null else next_step_at end),
         updated_at = now()
   where id = new.shop_id;
  return new;
end;
$$;
create trigger crm_calls_after_insert after insert on public.crm_calls
  for each row execute function public.crm_after_call();

create or replace function public.crm_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger crm_shops_touch before update on public.crm_shops
  for each row execute function public.crm_touch();

alter table public.crm_shops enable row level security;
alter table public.crm_calls enable row level security;

create policy crm_shops_admin on public.crm_shops
  for all to authenticated
  using (public.is_admin(array['operator']))
  with check (public.is_admin(array['operator']));

create policy crm_calls_admin on public.crm_calls
  for all to authenticated
  using (public.is_admin(array['operator']))
  with check (public.is_admin(array['operator']));

revoke all on public.crm_shops, public.crm_calls from anon;
grant select, insert, update, delete on public.crm_shops, public.crm_calls to authenticated;
revoke execute on function public.crm_after_call() from public, anon, authenticated;
