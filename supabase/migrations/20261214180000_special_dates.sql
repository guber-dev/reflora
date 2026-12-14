-- Flava 2.0: важные даты близких с напоминаниями (этап 6). Пуши по ним шлёт этап 7.
create table if not exists public.special_dates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  contact_id uuid references public.gift_contacts(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 42),
  on_date date not null,
  yearly boolean not null default true,
  remind boolean not null default true,
  lead_days smallint not null default 3 check (lead_days in (0, 1, 3, 7)),
  created_at timestamptz not null default now()
);
create index if not exists special_dates_owner_idx on public.special_dates(owner_id);

alter table public.special_dates enable row level security;
drop policy if exists "own special dates" on public.special_dates;
create policy "own special dates" on public.special_dates for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- контакт должен быть своим
create or replace function public.special_dates_check_contact() returns trigger language plpgsql as $$
begin
  if new.contact_id is not null and not exists (
    select 1 from public.gift_contacts c where c.id = new.contact_id and c.owner_id = new.owner_id and c.deleted_at is null
  ) then
    raise exception 'contact not yours';
  end if;
  return new;
end;
$$;
drop trigger if exists special_dates_contact_check on public.special_dates;
create trigger special_dates_contact_check before insert or update on public.special_dates
  for each row execute function public.special_dates_check_contact();

grant select, insert, update, delete on public.special_dates to authenticated;
