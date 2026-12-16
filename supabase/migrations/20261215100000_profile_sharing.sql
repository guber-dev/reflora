-- Flava 2.0: «Мой профиль». The owner chooses whether people who open their wishlist link
-- see their phone and birthday (the birthday lets them add a reminder to their own dates).
-- Phone stays in private_contacts (owner-only RLS); birth_date already lives in profiles.
-- Both flags are off by default: nothing new becomes visible until the owner turns it on.

alter table public.profiles
  add column if not exists share_phone boolean not null default false,
  add column if not exists share_birthday boolean not null default false;

-- What a wishlist link shows about its owner besides the bouquets. Only signed-in visitors,
-- only what the owner allowed, never for a blocked pair. The birthday is returned without the year.
create or replace function public.wishlist_owner_contact(p_code text)
returns table (owner_name text, phone text, birth_month int, birth_day int)
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null then return; end if;
  -- a blocked visitor with a still-valid token sees nothing
  if exists (select 1 from public.profiles where id = auth.uid() and status <> 'active') then return; end if;
  select * into r from public._resolve_wishlist(p_code);
  if r.owner is null or r.owner = auth.uid() then return; end if;
  if public.is_blocked_between(r.owner, auth.uid()) then return; end if;
  return query
  select p.display_name,
         case when p.share_phone then c.phone end,
         case when p.share_birthday and p.birth_date is not null then extract(month from p.birth_date)::int end,
         case when p.share_birthday and p.birth_date is not null then extract(day from p.birth_date)::int end
  from public.profiles p
  left join public.private_contacts c on c.user_id = p.id
  where p.id = r.owner and p.status = 'active'
    and ((p.share_phone and c.phone is not null) or (p.share_birthday and p.birth_date is not null));
end;
$$;
revoke execute on function public.wishlist_owner_contact(text) from public, anon;
grant execute on function public.wishlist_owner_contact(text) to authenticated;
